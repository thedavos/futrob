import type { PaymentProviderPort } from "@futrob/billing";
import { z } from "zod";
import {
  epoch,
  planUrl,
  remoteId,
  signedNotification,
  transport,
  unavailable,
  url,
} from "./transport.ts";

const session = z.object({ id: remoteId, url: z.string() });
const subscription = z.object({
  id: remoteId,
  status: z.string(),
  customer: remoteId,
  cancel_at_period_end: z.boolean(),
  items: z.object({ data: z.array(z.object({ price: z.object({ id: remoteId }) })).length(1) }),
  latest_invoice: z
    .object({
      id: remoteId,
      status: z.string().nullable(),
      amount_paid: z.number(),
      payment_intent: remoteId.nullish(),
      charge: remoteId.nullish(),
      payments: z
        .object({
          data: z.array(
            z.object({
              status: z.string(),
              payment: z.object({ payment_intent: remoteId.nullish(), charge: remoteId.nullish() }),
            }),
          ),
        })
        .nullish(),
      currency: z.string(),
      status_transitions: z.object({ paid_at: epoch.nullable() }),
      lines: z.object({
        data: z.array(
          z.object({
            period: z.object({ end: epoch }),
            pricing: z.object({ price_details: z.object({ price: remoteId }) }).nullish(),
            price: z.object({ id: remoteId }).nullish(),
          }),
        ),
      }),
    })
    .nullable(),
});
export function stripe(
  fetcher: typeof fetch,
  web: string,
  prices: PaymentProviderPort["prices"],
  secret: string,
  hook: string,
): PaymentProviderPort {
  const api = transport(fetcher, "https://api.stripe.com/v1", secret);
  return {
    key: "stripe",
    prices,
    notification: signedNotification("stripe", hook),
    async createCheckoutSession(o) {
      const back = planUrl(web, o);
      const result = session.parse(
        await api(
          "/checkout/sessions",
          new URLSearchParams({
            mode: "subscription",
            "line_items[0][price]": o.price,
            "line_items[0][quantity]": "1",
            success_url: back,
            cancel_url: back,
            "metadata[order]": o.id,
            "subscription_data[metadata][order]": o.id,
          }),
          { idempotency: o.id },
        ),
      );
      return { checkout: result.id, url: url(result.url), subscription: null, customer: null };
    },
    async cancel(o) {
      if (o.subscription) unavailable();
      await api("/checkout/sessions/" + o.checkout + "/expire", new URLSearchParams());
    },
    async createCustomerPortalSession(o) {
      return url(
        session.parse(
          await api(
            "/billing_portal/sessions",
            new URLSearchParams({
              customer: o.customer ?? unavailable(),
              return_url: planUrl(web, o),
            }),
          ),
        ).url,
      );
    },
    async submitEvidence(id, charge, summary, expected) {
      const dispute = z
        .object({
          id: remoteId,
          charge: remoteId,
          status: z.literal("needs_response"),
          amount: z.literal(expected.amount),
          currency: z.literal(expected.currency.toLowerCase()),
          reason: z.literal(expected.reason),
          evidence_details: z.object({
            has_evidence: z.literal(false),
            submission_count: z.literal(0),
            due_by: z.number(),
          }),
        })
        .parse(await api("/disputes/" + id));
      if (
        dispute.id !== id ||
        dispute.charge !== charge ||
        dispute.evidence_details.due_by <= Date.now() / 1000
      )
        unavailable();
      const result = z
        .object({ id: remoteId, status: z.string() })
        .parse(
          await api(
            "/disputes/" + id,
            new URLSearchParams({ "evidence[uncategorized_text]": summary, submit: "true" }),
            { idempotency: "futrob-dispute-" + id },
          ),
        );
      if (result.id !== id || result.status === "needs_response") unavailable();
    },
    async inspect(o) {
      let id = o.subscription;
      if (!id) {
        const c = z
          .object({ status: z.string(), subscription: remoteId.nullable() })
          .parse(await api("/checkout/sessions/" + o.checkout));
        if (c.status === "expired") return { phase: "closed" };
        if (!c.subscription) return { phase: "pending" };
        id = c.subscription;
      }
      const sub = subscription.parse(
        await api(
          "/subscriptions/" + id + "?expand[]=latest_invoice&expand[]=latest_invoice.payments",
        ),
      );
      if (sub.id !== id) unavailable();
      const link = { subscription: id, customer: sub.customer, ending: sub.cancel_at_period_end };
      if (["canceled", "incomplete_expired"].includes(sub.status))
        return { ...link, phase: "closed" };
      const invoice = sub.latest_invoice;
      if (
        sub.status !== "active" ||
        invoice?.status !== "paid" ||
        !invoice.status_transitions.paid_at
      )
        return { ...link, phase: "past_due" };
      const payment = invoice.payments?.data.find((p) => p.status === "paid")?.payment;
      const intent = invoice.payment_intent ?? payment?.payment_intent ?? undefined;
      let charge = invoice.charge ?? payment?.charge ?? undefined;
      let authentication: string | undefined;
      if (intent || charge) {
        // Authentication enrichment cannot block access after a successful invoice.
        try {
          const details = z.object({
            id: remoteId,
            payment_method_details: z
              .object({
                card: z
                  .object({ three_d_secure: z.object({ result: z.string() }).nullish() })
                  .nullish(),
              })
              .nullish(),
          });
          const info = charge
            ? details.parse(await api("/charges/" + charge))
            : z
                .object({ latest_charge: details })
                .parse(await api("/payment_intents/" + intent + "?expand[]=latest_charge"))
                .latest_charge;
          charge = info.id;
          authentication = info.payment_method_details?.card?.three_d_secure?.result;
        } catch {
          authentication = undefined;
        }
      }
      const price = sub.items.data[0]?.price.id ?? unavailable();
      const line =
        invoice.lines.data.find((l) => (l.pricing?.price_details.price ?? l.price?.id) === price) ??
        unavailable();
      return {
        ...link,
        phase: "active",
        price,
        paidUntil: line.period.end,
        receipt: {
          reference: invoice.id,
          intent,
          charge,
          authentication,
          amount: invoice.amount_paid,
          currency: invoice.currency.toUpperCase(),
          paidAt: invoice.status_transitions.paid_at,
        },
      };
    },
  };
}
