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
        expires_date: expiry,
        refunded_at: expiry.optional(),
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
    async active(customer, now) {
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
        const entitlement = subscriber.entitlements.futrob_player_plus;
        if (!entitlement?.expires_date) return false;
        const subscription = subscriber.subscriptions[entitlement.product_identifier];
        if (
          !subscription?.expires_date ||
          subscription.is_sandbox !== sandbox ||
          subscription.refunded_at
        )
          return false;
        // A canceled renewal retains access until the paid term or billing grace ends.
        const paidUntil = Math.min(
          Date.parse(entitlement.expires_date),
          Date.parse(subscription.expires_date),
        );
        const grace = subscription.grace_period_expires_date;
        return paidUntil > now.getTime() || Boolean(grace && Date.parse(grace) > now.getTime());
      } catch {
        throw new PaymentProviderUnavailable({
          code: "billing.payment_provider_unavailable",
          message: "Store unavailable",
        });
      }
    },
  };
}
