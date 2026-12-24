import type { PaymentProviderPort } from "@futrob/billing";
import { z } from "zod";
import { remoteId, signedNotification, transport, unavailable, url } from "./transport.ts";

const date = z.iso.datetime({ offset: true }).transform((v) => new Date(v));
const paid = z.object({
  id: remoteId,
  subscription_id: remoteId,
  origin: z.string().nullish(),
  currency_code: z.string(),
  billing_period: z.object({ ends_at: date }),
  billed_at: date,
  items: z.array(z.object({ price: z.object({ id: remoteId }) })).length(1),
  details: z.object({
    totals: z.object({
      total: z.coerce.number().default(0),
      credit: z.coerce.number().default(0),
      grand_total: z.coerce.number(),
    }),
  }),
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
  const readSubscription = async (id: string) => {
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
    return sub;
  };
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
    // A Paddle customer can pay for multiple organizations. Never issue a customer-wide session.
    async cancel(o) {
      if (o.subscription) {
        const sub = await readSubscription(o.subscription);
        if (sub.customer_id !== o.customer) unavailable();
        if (sub.status === "canceled") return;
        if (sub.status === "active" && sub.scheduled_change?.action === "cancel") return;
        if (sub.status !== "active" && sub.status !== "past_due") unavailable();
        // A scheduled cancellation leaves the overdue transaction eligible for retries.
        await api("/subscriptions/" + o.subscription + "/cancel", {
          effective_from: sub.status === "past_due" ? "immediately" : "next_billing_period",
        });
        return;
      }
      await api(
        "/transactions/" + (o.checkout ?? unavailable()),
        { status: "canceled" },
        { method: "PATCH" },
      );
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
      const sub = await readSubscription(id);
      const link = {
        subscription: id,
        customer: sub.customer_id,
        ending: sub.status === "active" && sub.scheduled_change?.action === "cancel",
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
      // Paddle applies the customer's credit balance automatically. Zero due is not proof of
      // payment, so require a positive renewal whose full total was covered by that credit.
      const totals = transaction.details.totals;
      const settledByCredit =
        transaction.origin === "subscription_recurring" &&
        totals.total > 0 &&
        totals.credit === totals.total &&
        totals.grand_total === 0;
      return {
        ...link,
        phase: "active",
        price: transaction.items[0]?.price.id,
        paidUntil: transaction.billing_period.ends_at,
        receipt: {
          reference: transaction.id,
          settledByCredit,
          amount: totals.grand_total,
          currency: transaction.currency_code,
          paidAt: transaction.billed_at,
        },
      };
    },
  };
}
