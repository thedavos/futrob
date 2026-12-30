import {
  MONTHLY_PRICE_USD,
  CheckoutDeclined,
  PaymentProviderUnavailable,
  type PaymentProviderPort,
} from "@futrob/billing";
import { z } from "zod";
import { epoch, remoteId, transport, unavailable } from "./transport.ts";

function many<T extends z.ZodType>(schema: T) {
  return z.union([z.array(schema), schema.transform((item) => [item])]).nullish();
}
const periods = many(
  z.object({
    period: z.number(),
    status: z.number(),
    charges: many(
      z.object({
        charge_id: remoteId.nullish(),
        charger_status: z.number(),
        charge_day: epoch,
        amount: z.number().optional(),
        currency: z.string().optional(),
      }),
    ),
  }),
);
const resource = z.object({ id: remoteId });
const plan = z.object({
  id: remoteId,
  amount: z.number(),
  currency: z.string(),
  interval_unit_time: z.number(),
  interval_count: z.number(),
  initial_cycles: z.object({
    count: z.literal(0),
    has_initial_charge: z.literal(false),
    amount: z.literal(0),
  }),
});

export function culqi(
  fetcher: typeof fetch,
  prices: PaymentProviderPort["prices"],
  secret: string,
  publicKey: string,
): PaymentProviderPort {
  const api = transport(fetcher, "https://api.culqi.com/v2", secret);
  return {
    key: "culqi",
    publicKey,
    prices,
    async createCheckoutSession(o, card) {
      if (!card?.accepted) unavailable();
      const { accepted, token, ...address } = card;
      const prepareCard = async () => {
        // Confirm the amount and recurrence before attaching a token to a recurring plan.
        const p = plan.parse(await api("/recurrent/plans/" + o.price));
        if (
          !accepted ||
          p.id !== o.price ||
          p.currency !== "USD" ||
          p.amount !== MONTHLY_PRICE_USD[o.plan] * 100 ||
          p.interval_unit_time !== 3 ||
          p.interval_count !== 1
        )
          throw new CheckoutDeclined({
            code: "billing.checkout_declined",
            message: "The recurring price does not match",
          });
        const customer = resource.parse(
          await api("/customers", { ...address, country_code: o.country }, { beforeCharge: true }),
        );
        const saved = resource.parse(
          await api(
            "/cards",
            { customer_id: customer.id, token_id: token },
            { beforeCharge: true },
          ),
        );
        return { customer, saved };
      };
      // No subscription exists before the final call. Let the organizer retry a failed tokenization.
      const { customer, saved } = await prepareCard().catch((error) => {
        if (error instanceof PaymentProviderUnavailable && error.rejected) throw error;
        throw new CheckoutDeclined({
          code: "billing.checkout_declined",
          message: "Unable to register this payment method",
        });
      });
      const subscription = resource.parse(
        await api("/recurrent/subscriptions/create", {
          card_id: saved.id,
          plan_id: o.price,
          tyc: accepted,
          metadata: { order: o.id },
        }),
      );
      return { checkout: null, subscription: subscription.id, customer: customer.id, url: null };
    },
    async cancel(o) {
      const result = z
        .object({ id: remoteId, delete: z.literal(true) })
        .parse(
          await api("/recurrent/subscriptions/" + o.subscription, undefined, { method: "DELETE" }),
        );
      if (result.id !== o.subscription) unavailable();
    },
    async inspect(o) {
      const sub = z
        .object({
          id: remoteId,
          status: z.number(),
          next_billing_date: epoch.nullish(),
          plan: z
            .object({
              plan_id: remoteId,
              amount: z.number(),
              currency: z.string().optional(),
              current: z.string().optional(),
            })
            .optional(),
          periods,
        })
        .parse(await api("/recurrent/subscriptions/" + o.subscription));
      if (sub.id !== o.subscription) unavailable();
      if ([4, 6].includes(sub.status)) return { phase: "closed" };
      const period = sub.periods
        ?.filter((p) => p.status !== 5 && p.status !== 6)
        .sort((a, b) => b.period - a.period)[0];
      const charge = period?.charges?.find((c) => c.charger_status === 1);
      if (
        sub.status !== 3 ||
        period?.status !== 1 ||
        !charge?.charge_id ||
        !sub.next_billing_date ||
        !sub.plan
      )
        return { phase: "past_due" };
      return {
        phase: "active",
        subscription: sub.id,
        price: sub.plan.plan_id,
        paidUntil: sub.next_billing_date,
        receipt: {
          reference: charge.charge_id,
          amount: charge.amount ?? sub.plan.amount,
          currency: charge.currency ?? sub.plan.currency ?? sub.plan.current ?? unavailable(),
          paidAt: charge.charge_day,
        },
      };
    },
  };
}
