import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, it, expect } from "vite-plus/test";
import {
  createOrganizationResponseSchema,
  getOrganizationPlanResponseSchema,
  paymentStatusSchema,
} from "@futrob/api-contracts";
import {
  createIsolatedSchema,
  migrateIsolatedSchema,
  type IsolatedSchema,
} from "@/testing/isolated-schema.ts";
import { seedActors } from "@/testing/seed-actors.ts";
import { buildAppWithModules, serviceHeaders, stubFetch } from "@/http/http-app.harness.ts";
import { parseResponse } from "@/http/parse-response.ts";
import { stripe } from "./stripe.ts";

const db = process.env.TEST_DATABASE_URL;
describe.skipIf(!db)("subscription reconciliation", () => {
  let isolated: IsolatedSchema;
  beforeAll(async () => {
    isolated = await createIsolatedSchema(db!, "checkout");
    await migrateIsolatedSchema(isolated.pool);
    await seedActors(isolated.pool, "organizer", "outsider");
  });
  afterAll(async () => {
    await isolated?.drop();
  });
  it("serializes checkout, authenticates notifications and grants only a paid period", async () => {
    let sessions = 0;
    let status = "incomplete";
    let now = new Date("2026-12-01T00:00:00Z");
    let period = new Date("2027-01-01T00:00:00Z");
    const processor = stripe(
      async (input, init) => {
        const path = new URL(String(input)).pathname;
        if (path === "/v1/checkout/sessions") {
          sessions++;
          expect(String(init?.body)).toContain("price_pro");
          return Response.json({ id: "cs_demo", url: "https://checkout.stripe.com/demo" });
        }
        if (path === "/v1/checkout/sessions/cs_demo")
          return Response.json({ status: "complete", subscription: "sub_demo" });
        expect(path).toBe("/v1/subscriptions/sub_demo");
        return Response.json({
          id: "sub_demo",
          customer: "cus_demo",
          status,
          cancel_at_period_end: false,
          items: { data: [{ price: { id: "price_pro" } }] },
          latest_invoice: {
            id: "in_" + period.getTime(),
            amount_paid: 900,
            currency: "usd",
            status: "paid",
            status_transitions: { paid_at: now.getTime() / 1000 },
            lines: {
              data: [
                {
                  period: { end: period.getTime() / 1000 },
                  pricing: { price_details: { price: "price_pro" } },
                },
              ],
            },
          },
        });
      },
      "https://futrob.test",
      { pro: "price_pro", league: "price_league" },
      "test",
      "secret",
    );
    const { app, modules } = buildAppWithModules(stubFetch, [], {
      pool: isolated.pool,
      clock: { now: () => now },
      payments: { routes: { PE: "stripe" }, providers: { stripe: processor } },
    });
    const created = await app.request("/api/v1/organizations", {
      method: "POST",
      headers: serviceHeaders("organizer"),
      body: JSON.stringify({ name: "Liga Online", timeZone: "UTC" }),
    });
    const { organizationId } = await parseResponse(createOrganizationResponseSchema, created);
    const path = "/api/v1/organizations/" + organizationId + "/billing/";
    const post = (body: unknown, actor = "organizer") =>
      app.request(path + "payments", {
        method: "POST",
        headers: serviceHeaders(actor),
        body: JSON.stringify(body),
      });
    const read = async () =>
      parseResponse(paymentStatusSchema, await post({ action: "status", country: "PE" }));
    const plan = async () =>
      (
        await parseResponse(
          getOrganizationPlanResponseSchema,
          await app.request(path + "plan", { headers: serviceHeaders("organizer") }),
        )
      ).plan.key;
    const checkout = { action: "checkout", country: "PE", plan: "pro" };
    expect((await post(checkout, "outsider")).status).toBe(403);
    expect((await post({ ...checkout, price: 1 })).status).toBe(400);
    expect((await post({ ...checkout, country: "US" })).status).toBe(503);
    const attempts = await Promise.all([post(checkout), post(checkout)]);
    expect(attempts.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(sessions).toBe(1);
    const orderId = (await read()).order?.id;
    expect(orderId).toBeTruthy();
    const refresh = async () =>
      expect((await post({ action: "refresh", orderId })).status).toBe(200);
    await refresh();
    expect(await plan()).toBe("free");
    const body = JSON.stringify({
      id: "evt_1",
      data: { object: { metadata: { order: orderId } } },
    });
    const time = now.getTime() / 1000;
    const signature = createHmac("sha256", "secret")
      .update(time + "." + body)
      .digest("hex");
    const hook = (value: string) =>
      app.request("/api/v1/billing/webhooks/stripe", {
        method: "POST",
        body: value,
        headers: { "stripe-signature": "t=" + time + ",v1=" + signature },
      });
    expect((await hook(body + " ")).status).toBe(401);
    status = "active";
    expect((await hook(body)).status).toBe(204);
    expect((await hook(body)).status).toBe(204);
    const errors: string[] = [];
    await modules.billing.payments?.reconcile(() => errors.push("failed"));
    expect(errors).toEqual([]);
    expect(await plan()).toBe("pro");
    await refresh();
    expect((await read()).receipts).toHaveLength(1);
    expect((await isolated.pool.query("SELECT * FROM billing_payment_events")).rowCount).toBe(1);
    expect((await isolated.pool.query("SELECT * FROM billing_plan_changes")).rowCount).toBe(1);
    status = "past_due";
    now = new Date("2027-01-04T00:00:00Z");
    await refresh();
    expect(await plan()).toBe("pro");
    now = new Date("2027-01-08T00:00:00Z");
    expect(await plan()).toBe("free");
    // A paid retry restores access. A stale response cannot shorten it.
    status = "active";
    period = new Date("2027-02-01T00:00:00Z");
    await refresh();
    expect(await plan()).toBe("pro");
    period = new Date("2027-01-01T00:00:00Z");
    expect((await post({ action: "refresh", orderId })).status).toBe(409);
    expect(await plan()).toBe("pro");
    status = "canceled";
    await refresh();
    expect((await read()).order).toBeNull();
    expect(await plan()).toBe("free");
    expect((await read()).receipts).toHaveLength(2);
  });
});
