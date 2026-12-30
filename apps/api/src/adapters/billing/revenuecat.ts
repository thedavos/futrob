import { PaymentProviderUnavailable, type PlayerStorePort } from "@futrob/billing";
import { z } from "zod";

const expiry = z.string().datetime({ offset: true }).nullable();
const subscriberResponse = z.object({
  subscriber: z.object({
    entitlements: z.record(
      z.string(),
      z.object({
        product_identifier: z.string(),
        expires_date: expiry,
      }),
    ),
    subscriptions: z.record(
      z.string(),
      z.object({
        is_sandbox: z.boolean(),
        store: z.string().optional(),
        expires_date: expiry,
        refunded_at: expiry.optional(),
        unsubscribe_detected_at: expiry.optional(),
        billing_issues_detected_at: expiry.optional(),
        auto_resume_date: expiry.optional(),
        grace_period_expires_date: expiry.optional(),
      }),
    ),
  }),
});

/** Only server-to-server subscriber data can grant access. Never ingest a client receipt. */
export function revenueCatFromEnv(
  source: NodeJS.ProcessEnv,
  fetcher: typeof fetch,
): PlayerStorePort | undefined {
  const key = source.REVENUECAT_API_KEY?.trim();
  if (!key) return undefined;
  const sandbox = source.REVENUECAT_ENVIRONMENT === "sandbox";
  const sandboxOrigin =
    source.WEB_BASE_URL || (source.NODE_ENV === "production" ? "" : "http://localhost");
  if (
    (!sandbox && source.REVENUECAT_ENVIRONMENT !== "production") ||
    (sandbox &&
      !/^https?:\/\/(?:localhost|127\.0\.0\.1|staging\.futrob\.com)(?::\d+)?\/?$/.test(
        sandboxOrigin,
      )) ||
    !(key.startsWith("sk_") || (sandbox && key.startsWith("test_")))
  ) {
    throw new Error("Invalid RevenueCat server environment or API key");
  }
  // Apple reviews the production binary with sandbox purchases. Trust them for one account only.
  const reviewer = source.REVENUECAT_APP_REVIEW_ACTOR_ID?.trim();
  if (reviewer && (sandbox || !/^[\w-]+$/.test(reviewer))) {
    throw new Error("Invalid RevenueCat App Review account");
  }

  return {
    async status(customer, now, actorId) {
      const review = Boolean(reviewer) && actorId === reviewer;
      const accepted = (item: { is_sandbox: boolean; store?: string }) =>
        item.is_sandbox === sandbox || (review && item.is_sandbox && item.store === "app_store");
      try {
        const result = await fetcher(
          "https://api.revenuecat.com/v1/subscribers/" + encodeURIComponent(customer),
          {
            headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
            redirect: "error",
            signal: AbortSignal.timeout(5000),
          },
        );
        if (!result.ok) throw new Error("Subscriber lookup failed");
        const { subscriber } = subscriberResponse.parse(await result.json());
        const current = now.getTime();
        const future = (date: string | null | undefined) =>
          Boolean(date && Date.parse(date) > current);
        // Prevent a duplicate checkout while another subscription can still renew or retry.
        const purchases = Object.values(subscriber.subscriptions).filter(
          (item) => accepted(item) && !item.refunded_at && Boolean(item.expires_date),
        );
        const paid = (item: (typeof purchases)[number]) =>
          future(item.expires_date) || future(item.grace_period_expires_date);
        const renews = (item: (typeof purchases)[number]) =>
          !item.unsubscribe_detected_at &&
          (paid(item) || future(item.auto_resume_date) || Boolean(item.billing_issues_detected_at));
        // A reviewer with a real subscription, even canceled but still paid, must not buy again.
        const real = review
          ? purchases.find((item) => !item.is_sandbox && (paid(item) || renews(item)))
          : undefined;
        const renewal = real ?? purchases.find(renews);
        const entitlement = subscriber.entitlements.futrob_player_plus;
        const subscription =
          entitlement && subscriber.subscriptions[entitlement.product_identifier];
        if (future(entitlement?.expires_date) && !subscription) {
          throw new Error("Missing subscription for current entitlement");
        }
        const active = Boolean(
          entitlement?.expires_date &&
          subscription?.expires_date &&
          accepted(subscription) &&
          !subscription.refunded_at &&
          ((future(entitlement.expires_date) && future(subscription.expires_date)) ||
            future(subscription.grace_period_expires_date)),
        );
        const renewalStore = renewal?.store;
        const status = {
          sandbox: sandbox || (review && !real),
          active,
          renewalPending: Boolean(renewal),
        };
        if (renewalStore === "play_store" || renewalStore === "app_store")
          return { ...status, renewalStore };
        return status;
      } catch {
        throw new PaymentProviderUnavailable({
          code: "billing.payment_provider_unavailable",
          message: "Store unavailable",
        });
      }
    },
  };
}
