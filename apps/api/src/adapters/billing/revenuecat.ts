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

  return {
    sandbox,
    async status(customer, now) {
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
        const renewal = Object.values(subscriber.subscriptions).find(
          (item) =>
            item.is_sandbox === sandbox &&
            !item.refunded_at &&
            !item.unsubscribe_detected_at &&
            Boolean(item.expires_date) &&
            (future(item.expires_date) ||
              future(item.grace_period_expires_date) ||
              future(item.auto_resume_date) ||
              Boolean(item.billing_issues_detected_at)),
        );
        const entitlement = subscriber.entitlements.futrob_player_plus;
        const subscription =
          entitlement && subscriber.subscriptions[entitlement.product_identifier];
        if (future(entitlement?.expires_date) && !subscription) {
          throw new Error("Missing subscription for current entitlement");
        }
        const active = Boolean(
          entitlement?.expires_date &&
          subscription?.expires_date &&
          subscription.is_sandbox === sandbox &&
          !subscription.refunded_at &&
          ((future(entitlement.expires_date) && future(subscription.expires_date)) ||
            future(subscription.grace_period_expires_date)),
        );
        const renewalStore = renewal?.store;
        const status = { active, renewalPending: Boolean(renewal) };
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
