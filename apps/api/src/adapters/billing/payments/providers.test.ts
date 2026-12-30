import { stripe } from "./stripe.ts";
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vite-plus/test";
import type { PaymentOrder } from "@futrob/billing";
import { asActorId, asOrganizationId, MS_PER_DAY } from "@futrob/shared-kernel";
import { paymentSettings } from "@/di/payment-settings.ts";
import { paddle } from "./paddle.ts";
import { culqi } from "./culqi.ts";
import { signedNotification } from "./transport.ts";

const prices = { pro: "price_pro", league: "price_league" };
const order: PaymentOrder = {
  id: "order1",
  subject: { type: "organization", organizationId: asOrganizationId("a") },
  plan: "pro",
  price: prices.pro,
  country: "PE",
  provider: "culqi",
  checkout: null,
  subscription: null,
  phase: "creating",
  paidUntil: null,
  customer: null,
  url: null,
  ending: false,
};
const card = {
  accepted: true as const,
  email: "person@example.com",
  address: "Avenida 123",
  address_city: "Lima",
  first_name: "Test",
  last_name: "Person",
  phone_number: "123456789",
  token: "tkn_test_token",
};
describe("processor adapters", () => {
  it("keeps payments off by default and refuses invalid settings", () => {
    expect(paymentSettings({}, "https://example.com", fetch)).toBeUndefined();
    expect(() =>
      paymentSettings(
        { BILLING_ROUTES: '{"PE":"culqi"}', BILLING_MODE: "test" },
        "https://example.com",
        fetch,
      ),
    ).toThrow("CULQI_PRICE");
  });
  it("routes a separate Stripe price and checkout return to the player", async () => {
    const web = "https://example.com";
    const env = {
      BILLING_ROUTES: '{"*":"stripe"}',
      BILLING_MODE: "test",
      STRIPE_PRICE_PRO_MONTHLY: prices.pro,
      STRIPE_PRICE_LEAGUE_MONTHLY: prices.league,
      STRIPE_SECRET_KEY: "sk_test_fake",
      STRIPE_WEBHOOK_SECRET: "whsec_fake",
    };
    expect(
      paymentSettings(env, web, fetch)?.providers.stripe?.prices.player_premium,
    ).toBeUndefined();
    expect(() =>
      paymentSettings({ ...env, STRIPE_PRICE_PLAYER_PLUS_MONTHLY: prices.pro }, web, fetch),
    ).toThrow("Invalid monthly prices");
    const requests: URLSearchParams[] = [];
    const gateway = paymentSettings(
      { ...env, STRIPE_PRICE_PLAYER_PLUS_MONTHLY: "price_player" },
      web,
      async (_input, init) => {
        requests.push(new URLSearchParams(String(init?.body)));
        return Response.json({ id: "cs_plus", url: "https://checkout.example.com" });
      },
    )?.providers.stripe;
    if (!gateway?.prices.player_premium) throw new Error("Player price unavailable");
    const personal = {
      ...order,
      provider: "stripe" as const,
      subject: { type: "actor" as const, actorId: asActorId("actor") },
      plan: "player_premium" as const,
      price: gateway.prices.player_premium,
    };
    await gateway.createCheckoutSession(personal);
    await gateway.createCustomerPortalSession?.({ ...personal, customer: "cus_plus" });
    const back = web + "/player/statistics?plus=manage";
    expect(requests[0]?.get("line_items[0][price]")).toBe("price_player");
    expect(requests[0]?.get("success_url")).toBe(back);
    expect(requests[0]?.get("cancel_url")).toBe(back);
    expect(requests[1]?.get("return_url")).toBe(back);
  });
  it("verifies Paddle timestamps, signatures and exact payload", () => {
    const verify = signedNotification("paddle", "key");
    const body = JSON.stringify({ event_id: "evt_1", data: { custom_data: { order: order.id } } });
    const signature =
      "ts=123;h1=" +
      createHmac("sha256", "key")
        .update("123:" + body)
        .digest("hex");
    expect(verify(body, signature, new Date(123000))).toEqual({ event: "evt_1", order: order.id });
    expect(verify(body + " ", signature, new Date(123000))).toBeNull();
    expect(verify(body, signature, new Date(900000))).toBeNull();
  });
  it("reads a completed Paddle transaction belonging to the subscription", async () => {
    const responses = [
      { id: "txn_demo", checkout: { url: "https://example.com/?_ptxn=txn_demo" } },
      { status: "completed", subscription_id: "sub_demo" },
      { id: "sub_demo", status: "active", customer_id: "ctm_demo", scheduled_change: null },
      [
        {
          id: "txn_demo",
          subscription_id: "sub_demo",
          currency_code: "USD",
          billing_period: { ends_at: "2027-01-01T10:00:00Z" },
          billed_at: "2026-12-01T10:00:00Z",
          items: [{ price: { id: prices.pro } }],
          details: { totals: { grand_total: "900" } },
        },
      ],
    ];
    const gateway = paddle(
      async () => Response.json({ data: responses.shift() }),
      prices,
      "key",
      "hook",
      true,
      "test_token",
    );
    const session = await gateway.createCheckoutSession(order);
    expect(await gateway.inspect({ ...order, ...session })).toMatchObject({
      phase: "active",
      subscription: "sub_demo",
      receipt: { amount: 900, settledByCredit: false },
    });
  });
  it("marks a Paddle renewal paid in full from the credit balance", async () => {
    let origin = "subscription_recurring";
    let totals = { total: "900", credit: "900", grand_total: "0" };
    const gateway = paddle(
      async (input) =>
        Response.json({
          data: String(input).includes("/transactions?")
            ? [
                {
                  id: "txn_renewal",
                  subscription_id: "sub_demo",
                  origin,
                  currency_code: "USD",
                  billing_period: { ends_at: "2027-02-01T10:00:00Z" },
                  billed_at: "2027-01-01T10:00:00Z",
                  items: [{ price: { id: prices.pro } }],
                  details: { totals },
                },
              ]
            : { id: "sub_demo", status: "active", customer_id: "ctm_demo", scheduled_change: null },
        }),
      prices,
      "key",
      "hook",
      true,
      "test_token",
    );
    const renewal = { ...order, provider: "paddle" as const, subscription: "sub_demo" };
    expect(await gateway.inspect(renewal)).toMatchObject({
      phase: "active",
      receipt: { reference: "txn_renewal", amount: 0, settledByCredit: true },
    });
    totals = { total: "900", credit: "600", grand_total: "0" };
    expect((await gateway.inspect(renewal)).receipt?.settledByCredit).toBe(false);
    origin = "subscription_payment_method_change";
    totals = { total: "0", credit: "0", grand_total: "0" };
    expect((await gateway.inspect(renewal)).receipt?.settledByCredit).toBe(false);
    origin = "subscription_update";
    totals = { total: "900", credit: "900", grand_total: "0" };
    expect((await gateway.inspect(renewal)).receipt?.settledByCredit).toBe(false);
  });
  it("uses only the current Stripe item and accepts a proration-only immediate change", async () => {
    let reason = "subscription_cycle";
    let paged = false;
    let classic = false;
    let cancelAt: number | null = null;
    const gateway = stripe(
      async (input) => {
        if (
          String(input).endsWith("/invoices/in_change/lines?limit=100&starting_after=il_proration")
        ) {
          return Response.json({
            has_more: false,
            data: [
              {
                subscription_item: "si_current",
                proration: false,
                price: { id: prices.league },
                period: { end: 1802900000 },
              },
            ],
          });
        }
        return Response.json({
          id: "sub_plan",
          customer: "customer",
          status: "active",
          cancel_at_period_end: classic,
          cancel_at: cancelAt,
          items: { data: [{ id: "si_current", price: { id: prices.league } }] },
          latest_invoice: {
            id: "in_change",
            billing_reason: reason,
            status: "paid",
            amount_paid: 1100,
            currency: "usd",
            status_transitions: { paid_at: 1800000000 },
            lines: {
              has_more: paged,
              data: [
                {
                  subscription_item: "si_other",
                  proration: false,
                  price: { id: prices.league },
                  period: { end: 1900000000 },
                },
                {
                  id: "il_proration",
                  subscription_item: "si_current",
                  proration: true,
                  price: { id: prices.league },
                  period: { end: 1800300000 },
                },
              ],
            },
          },
        });
      },
      "https://futrob.test",
      prices,
      "test",
      "hook",
    );
    const active = { ...order, provider: "stripe" as const, subscription: "sub_plan" };
    await expect(gateway.inspect(active)).rejects.toMatchObject({
      code: "billing.payment_provider_unavailable",
    });
    reason = "subscription_update";
    expect(await gateway.inspect(active)).toMatchObject({
      price: prices.league,
      paidUntil: new Date(1800300000000),
    });
    paged = true;
    reason = "subscription_cycle";
    expect(await gateway.inspect(active)).toMatchObject({
      paidUntil: new Date(1802900000000),
      ending: false,
    });
    classic = true;
    expect(await gateway.inspect(active)).toMatchObject({ ending: true });
    classic = false;
    cancelAt = 1802900000 + MS_PER_DAY / 1000;
    expect(await gateway.inspect(active)).toMatchObject({ ending: false });
    cancelAt = 1802900000;
    expect(await gateway.inspect(active)).toMatchObject({ ending: true });
  });
  const monthlyPlan = {
    id: prices.pro,
    amount: 900,
    currency: "USD",
    interval_unit_time: 3,
    interval_count: 1,
  };
  it.each([
    { count: 1, has_initial_charge: true, amount: 1900 },
    { count: 0, has_initial_charge: true, amount: 1900 },
    { count: 1, has_initial_charge: false, amount: 0 },
    { count: 0, has_initial_charge: false, amount: 1900 },
    undefined,
  ])(
    "rejects unverified or nonstandard Culqi initial cycles before registering the card (%j)",
    async (initial_cycles) => {
      const calls: string[] = [];
      const gateway = culqi(
        async (url) => {
          calls.push(new URL(String(url)).pathname);
          return Response.json({ ...monthlyPlan, initial_cycles });
        },
        prices,
        "secret",
        "public",
      );
      await expect(gateway.createCheckoutSession(order, card)).rejects.toMatchObject({
        code: "billing.checkout_declined",
      });
      expect(calls).toEqual(["/v2/recurrent/plans/price_pro"]);
    },
  );
  it.each([
    { step: "the plan check", path: "/v2/recurrent/plans/price_pro", status: 401 },
    { step: "the card", path: "/v2/cards", status: 429 },
    { step: "the subscription", path: "/v2/recurrent/subscriptions/create", status: 403 },
  ])("reports a Culqi $status on $step as unavailable, not declined", async ({ path, status }) => {
    const calls: string[] = [];
    const gateway = culqi(
      async (url) => {
        const { pathname } = new URL(String(url));
        calls.push(pathname);
        if (pathname === path) return Response.json({}, { status });
        return Response.json(
          pathname.includes("/plans/")
            ? {
                ...monthlyPlan,
                initial_cycles: {
                  count: 0,
                  has_initial_charge: false,
                  amount: 0,
                  interval_unit_time: 1,
                },
              }
            : { id: "obj_a" },
        );
      },
      prices,
      "secret",
      "public",
    );
    await expect(gateway.createCheckoutSession(order, card)).rejects.toMatchObject({
      code: "billing.payment_provider_unavailable",
      rejected: true,
    });
    expect(calls.at(-1)).toBe(path);
  });
  it("validates the monthly Culqi plan and requires a successful charge", async () => {
    const responses = [
      {
        ...monthlyPlan,
        initial_cycles: { count: 0, has_initial_charge: false, amount: 0, interval_unit_time: 1 },
      },
      { id: "cus_a" },
      { id: "crd_a" },
      { id: "sxn_a" },
      { id: "sxn_a", status: 1 },
      {
        id: "sxn_a",
        status: 3,
        next_billing_date: 1800000000,
        plan: { plan_id: prices.pro, currency: "USD", amount: 900 },
        periods: [
          {
            period: 1,
            status: 1,
            charges: [{ charge_id: "chr_a", charger_status: 1, charge_day: 1799000000 }],
          },
        ],
      },
      { id: "sxn_a", delete: true },
    ];
    const gateway = culqi(async () => Response.json(responses.shift()), prices, "secret", "public");
    const session = await gateway.createCheckoutSession(order, card);
    const pending = { ...order, ...session };
    expect((await gateway.inspect(pending)).phase).not.toBe("active");
    expect(await gateway.inspect(pending)).toMatchObject({
      phase: "active",
      receipt: { reference: "chr_a", amount: 900 },
    });
    await gateway.cancel?.(pending);
    expect(responses).toHaveLength(0);
  });
});
