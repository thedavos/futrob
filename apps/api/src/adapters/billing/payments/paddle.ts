import type { PaymentProviderPort } from "@futrob/billing";
import { z } from "zod";
import { remoteId, signedNotification, transport, unavailable, url } from "./transport.ts";

const date = z.iso.datetime({ offset: true }).transform((v) => new Date(v));
const paid = z.object({
  id: remoteId,
  subscription_id: remoteId,
  currency_code: z.string(),
  billing_period: z.object({ ends_at: date }),
  billed_at: date,
  items: z.array(z.object({ price: z.object({ id: remoteId }) })).length(1),
  details: z.object({ totals: z.object({ grand_total: z.coerce.number() }) }),
});
export function paddle(
  fetcher: typeof fetch,
  prices: PaymentProviderPort["prices"],
  secret: string,
  hook: string,
  sandbox: boolean,
  publicKey: string,
): PaymentProviderPort {
  const api = transport(
    fetcher,
    sandbox ? "https://sandbox-api.paddle.com" : "https://api.paddle.com",
    secret,
  );
  return {
    key: "paddle",
    publicKey,
    prices,
    notification: signedNotification("paddle", hook),
    async createCheckoutSession(o) {
      const { data } = z
        .object({ data: z.object({ id: remoteId, checkout: z.object({ url: z.string() }) }) })
        .parse(
          await api("/transactions", {
            items: [{ price_id: o.price, quantity: 1 }],
            collection_mode: "automatic",
            custom_data: { order: o.id },
          }),
        );
      return { checkout: data.id, url: url(data.checkout.url), customer: null, subscription: null };
    },
    async cancel(o) {
      if (o.subscription) unavailable();
      await api("/transactions/" + o.checkout, { status: "canceled" }, { method: "PATCH" });
    },
    async createCustomerPortalSession(o) {
      const { data } = z
        .object({
          data: z.object({ urls: z.object({ general: z.object({ overview: z.string() }) }) }),
        })
        .parse(
          await api("/customers/" + o.customer + "/portal-sessions", {
            subscription_ids: [o.subscription ?? unavailable()],
          }),
        );
      return url(data.urls.general.overview);
    },
    async inspect(o) {
      let id = o.subscription;
      if (!id) {
        const { data } = z
          .object({ data: z.object({ status: z.string(), subscription_id: remoteId.nullable() }) })
          .parse(await api("/transactions/" + o.checkout));
        if (data.status === "canceled") return { phase: "closed" };
        if (!data.subscription_id) return { phase: "pending" };
        id = data.subscription_id;
      }
      const { data: sub } = z
        .object({
          data: z.object({
            id: remoteId,
            status: z.string(),
            customer_id: remoteId,
            scheduled_change: z.object({ action: z.string() }).nullable(),
          }),
        })
        .parse(await api("/subscriptions/" + id));
      if (sub.id !== id) unavailable();
      const link = {
        subscription: id,
        customer: sub.customer_id,
        ending: sub.scheduled_change?.action === "cancel",
      };
      if (sub.status === "canceled") return { ...link, phase: "closed" };
      if (sub.status !== "active") return { ...link, phase: "past_due" };
      const { data } = z
        .object({ data: z.array(paid) })
        .parse(
          await api(
            "/transactions?subscription_id=" +
              id +
              "&status=completed&order_by=id%5BDESC%5D&per_page=1",
          ),
        );
      const transaction = data[0];
      if (!transaction || transaction.subscription_id !== id) return { ...link, phase: "past_due" };
      return {
        ...link,
        phase: "active",
        price: transaction.items[0]?.price.id,
        paidUntil: transaction.billing_period.ends_at,
        receipt: {
          reference: transaction.id,
          amount: transaction.details.totals.grand_total,
          currency: transaction.currency_code,
          paidAt: transaction.billed_at,
        },
      };
    },
  };
}
