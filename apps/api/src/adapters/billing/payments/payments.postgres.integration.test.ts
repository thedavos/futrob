import { CHECKOUT_VERSION } from "@futrob/billing";
import { verifiedActorEmail } from "@/adapters/identity/actor-contact.reader.ts";
import { asActorId, asOrganizationId } from "@futrob/shared-kernel";
import { observeBillingMail, dispatchBillingMail, purgeOldEvidence } from "./communications.ts";
import { InMemoryEmailSender } from "@/adapters/notifications/in-memory-email-sender.ts";
import { disputeResultSchema } from "@futrob/api-contracts";
import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, it, expect } from "vite-plus/test";
import {
  createOrganizationResponseSchema,
  getOrganizationPlanResponseSchema,
  paymentStatusSchema,
} from "@futrob/api-contracts";
import {
  createIsolatedSchema,
  insertTenant,
  migrateIsolatedSchema,
  type IsolatedSchema,
} from "@/testing/isolated-schema.ts";
import { seedActors } from "@/testing/seed-actors.ts";
import { paymentSettings } from "@/di/payment-settings.ts";
import { buildAppWithModules, serviceHeaders, stubFetch } from "@/http/http-app.harness.ts";
import { parseResponse } from "@/http/parse-response.ts";
import { signedNotification } from "./transport.ts";
import { recordNotice } from "./notices.ts";
import { paddle } from "./paddle.ts";
import { stripe } from "./stripe.ts";

const pausedStripe = {
  BILLING_MODE: "test",
  BILLING_ROUTES: "{}",
  BILLING_LEGACY_PROVIDERS: "stripe",
  STRIPE_PRICE_PRO_MONTHLY: "price_pro",
  STRIPE_PRICE_LEAGUE_MONTHLY: "price_league",
  STRIPE_PRICE_PLAYER_PLUS_MONTHLY: "price_plus",
  STRIPE_SECRET_KEY: "sk_test_fake",
  STRIPE_WEBHOOK_SECRET: "whsec_fake",
};

function stripeSignature(body: string, time: number, secret: string) {
  const mac = createHmac("sha256", secret)
    .update(time + "." + body)
    .digest("hex");
  return "t=" + time + ",v1=" + mac;
}

const db = process.env.TEST_DATABASE_URL;
describe.skipIf(!db)("subscription reconciliation", () => {
  let isolated: IsolatedSchema;
  beforeAll(async () => {
    isolated = await createIsolatedSchema(db!, "checkout");
    await migrateIsolatedSchema(isolated.pool);
    await seedActors(isolated.pool, "organizer", "outsider", "admin");
    await isolated.pool.query(
      "INSERT INTO actor_contact_profiles(actor_id,display_name,email,email_verified,updated_at) VALUES ('organizer','Test','test@example.org',true,now())",
    );
  });
  afterAll(async () => {
    await isolated?.drop();
  });
  it("reconciles Player Plus and organization orders in one batch while sales are paused", async ({
    onTestFinished,
  }) => {
    const batch = await createIsolatedSchema(db!, "paused_sales");
    onTestFinished(() => batch.drop());
    const { pool } = batch;
    await migrateIsolatedSchema(pool);
    await insertTenant(pool, "league", "cup");
    await seedActors(pool, "player");
    await pool.query(
      `INSERT INTO billing_orders(id,actor_id,organization_id,provider,country,plan_key,price_id,phase,checkout_id)
       VALUES ('personal','player',NULL,'stripe','PE','player_premium','price_plus','pending','cs_plus'),
              ('team',NULL,'league','stripe','PE','pro','price_pro','pending','cs_pro')`,
    );
    const inspected: string[] = [];
    const payments = paymentSettings(pausedStripe, "https://futrob.test", async (input) => {
      inspected.push(new URL(String(input)).pathname);
      return Response.json({ status: "expired", subscription: null });
    });
    const { modules } = buildAppWithModules(stubFetch, [], { pool, payments });
    await modules.billing.payments?.reconcile(() => {
      throw new Error("Mixed batch reconciliation failed");
    });
    expect(inspected.sort()).toEqual([
      "/v1/checkout/sessions/cs_plus",
      "/v1/checkout/sessions/cs_pro",
    ]);
    expect((await pool.query("SELECT id, phase FROM billing_orders ORDER BY id")).rows).toEqual([
      { id: "personal", phase: "closed" },
      { id: "team", phase: "closed" },
    ]);
  });

  it("queues a dispute for a closed Player Plus order while sales are paused", async ({
    onTestFinished,
  }) => {
    const history = await createIsolatedSchema(db!, "paused_disputes");
    onTestFinished(() => history.drop());
    const { pool } = history;
    await migrateIsolatedSchema(pool);
    await seedActors(pool, "player", "admin");
    await pool.query(
      `INSERT INTO billing_orders(id,actor_id,provider,country,plan_key,price_id,phase)
         VALUES ('past','player','stripe','PE','player_premium','price_plus','closed');
       INSERT INTO billing_receipts(order_id,reference,amount,currency,paid_at)
         VALUES ('past','in_plus',300,'USD','2026-11-01');
       INSERT INTO billing_payment_evidence(order_id,reference,provider,plan_key,price_id,paid_until,charge_id)
         VALUES ('past','in_plus','stripe','player_premium','price_plus','2026-12-01','ch_plus')`,
    );
    const now = new Date("2026-12-10T12:00:00Z");
    const { app, modules } = buildAppWithModules(stubFetch, [], {
      pool,
      clock: { now: () => now },
      payments: paymentSettings(pausedStripe, "https://futrob.test", stubFetch),
    });
    const time = now.getTime() / 1000;
    const body = JSON.stringify({
      type: "charge.dispute.created",
      id: "evt_plus",
      created: time,
      data: {
        object: {
          id: "dp_plus",
          charge: "ch_plus",
          status: "needs_response",
          amount: 300,
          currency: "usd",
        },
      },
    });
    const response = await app.request("/v1/billing/webhooks/stripe", {
      method: "POST",
      body,
      headers: {
        "stripe-signature": stripeSignature(body, time, pausedStripe.STRIPE_WEBHOOK_SECRET),
      },
    });
    expect(response.status).toBe(204);
    await modules.authorization.bootstrapInitialSuperuser(asActorId("admin"));
    const queue = await app.request("/v1/billing/disputes", {
      method: "POST",
      headers: serviceHeaders("admin"),
      body: JSON.stringify({ action: "list" }),
    });
    expect(await parseResponse(disputeResultSchema, queue)).toMatchObject({
      cases: [{ externalId: "dp_plus", status: "open", reference: "in_plus" }],
    });
  });

  it("PAG-03 releases a refused order but preserves an ambiguous checkout across restarts", async ({
    onTestFinished,
  }) => {
    const batch = await createIsolatedSchema(db!, "ambiguous_checkout");
    onTestFinished(() => batch.drop());
    const { pool } = batch;
    await migrateIsolatedSchema(pool);
    await seedActors(pool, "buyer");
    await pool.query(
      "INSERT INTO actor_contact_profiles(actor_id,display_name,email,email_verified,updated_at) VALUES ('buyer','Buyer','buyer@example.test',true,now())",
    );
    const attempts: string[] = [];
    const payments = paymentSettings(
      { ...pausedStripe, BILLING_ROUTES: '{"PE":"stripe"}' },
      "https://futrob.test",
      async (input, init) => {
        expect(new URL(String(input)).pathname).toBe("/v1/checkout/sessions");
        attempts.push(new Headers(init?.headers).get("Idempotency-Key") ?? "");
        if (attempts.length === 1) return Response.json({}, { status: 402 });
        if (attempts.length <= 4) {
          return Response.json({}, { status: [401, 403, 429][attempts.length - 2] });
        }
        // The provider received the last checkout, but its reply never reached the API.
        throw new TypeError("Connection closed");
      },
    );
    const boot = () => buildAppWithModules(stubFetch, [], { pool, payments }).app;
    let app = boot();
    const headers = serviceHeaders("buyer");
    const created = await app.request("/v1/organizations", {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "Copa Checkout", timeZone: "UTC" }),
    });
    const { organizationId } = await parseResponse(createOrganizationResponseSchema, created);
    const path = "/v1/organizations/" + organizationId + "/billing/";
    const post = (body: object) =>
      app.request(path + "payments", { method: "POST", headers, body: JSON.stringify(body) });
    const checkout = () =>
      post({
        action: "checkout",
        accepted: true,
        locale: "es",
        version: CHECKOUT_VERSION,
        country: "PE",
        plan: "pro",
      });
    const status = async () =>
      parseResponse(paymentStatusSchema, await post({ action: "status", country: "PE" }));
    const declined = await checkout();
    expect(declined.status).toBe(400);
    expect(await declined.json()).toMatchObject({ code: "billing.checkout_declined" });
    expect((await status()).order).toBeNull();
    // Bad credentials and rate limits never reach the checkout, so each one can be retried.
    for (const refusal of [401, 403, 429]) {
      expect((await checkout()).status, `provider ${refusal}`).toBe(503);
      expect((await status()).order, `provider ${refusal}`).toBeNull();
    }
    expect((await checkout()).status).toBe(503);
    app = boot();
    expect((await checkout()).status).toBe(409);
    expect(new Set(attempts).size).toBe(5);
    const ambiguous = attempts[4];
    expect((await status()).order).toMatchObject({ id: ambiguous, phase: "creating", url: null });
    expect((await post({ action: "refresh", orderId: ambiguous })).status).toBe(200);
    expect((await status()).receipts).toEqual([]);
    const plan = await parseResponse(
      getOrganizationPlanResponseSchema,
      await app.request(path + "plan", { headers }),
    );
    expect(plan.plan.key).toBe("free");
  });

  it("refuses to sell a plan that a manual assignment already includes", async ({
    onTestFinished,
  }) => {
    const batch = await createIsolatedSchema(db!, "manual_plan");
    onTestFinished(() => batch.drop());
    const { pool } = batch;
    await migrateIsolatedSchema(pool);
    await seedActors(pool, "organizer", "admin");
    await pool.query(
      "INSERT INTO actor_contact_profiles(actor_id,display_name,email,email_verified,updated_at) VALUES ('organizer','Test','test@example.org',true,now())",
    );
    const sold: string[] = [];
    const payments = paymentSettings(
      { ...pausedStripe, BILLING_ROUTES: '{"PE":"stripe"}' },
      "https://futrob.test",
      async (_input, init) => {
        const body = new URLSearchParams(String(init?.body));
        sold.push(body.get("line_items[0][price]") ?? "");
        return Response.json({ id: "cs_upgrade", url: "https://checkout.stripe.com/upgrade" });
      },
    );
    const { app, modules } = buildAppWithModules(stubFetch, [], { pool, payments });
    const admin = asActorId("admin");
    await modules.organizations.repositories.platformRoles.assignSuperuser({
      actorId: admin,
      role: "superuser",
      assignedByActorId: admin,
      createdAt: new Date(),
    });
    const headers = serviceHeaders("organizer");
    const created = await app.request("/v1/organizations", {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "Copa Manual", timeZone: "UTC" }),
    });
    const { organizationId } = await parseResponse(createOrganizationResponseSchema, created);
    const assign = async (planKey: "pro" | "league") =>
      (
        await modules.billing.useCases.assignOrganizationPlan.execute({
          actorId: admin,
          organizationId: asOrganizationId(organizationId),
          planKey,
          state: { status: "active" },
          reason: "beta",
        })
      ).unwrap();
    const checkout = async (plan: "pro" | "league") => {
      const response = await app.request(`/v1/organizations/${organizationId}/billing/payments`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          action: "checkout",
          accepted: true,
          locale: "es",
          version: CHECKOUT_VERSION,
          country: "PE",
          plan,
        }),
      });
      return response.status;
    };

    await assign("league");
    expect([await checkout("pro"), await checkout("league")]).toEqual([409, 409]);
    await assign("pro");
    expect(await checkout("pro")).toBe(409);
    expect(sold).toEqual([]);
    expect(await checkout("league")).toBe(200);
    expect(sold).toEqual(["price_league"]);
  });

  it("serializes checkout, authenticates notifications and grants only a paid period", async () => {
    let sessions = 0;
    let submissions = 0;
    let preflightChecks = 0;
    let staged = true;
    let status = "incomplete";
    let upgraded = false;
    let cancelAt: number | null = null;
    let now = new Date("2026-12-01T00:00:00Z");
    let period = new Date("2027-01-01T00:00:00Z");
    const processor = stripe(
      async (input, init) => {
        const path = new URL(String(input)).pathname;
        if (path === "/v1/disputes/dp_test") {
          if (init?.method === "POST") {
            submissions++;
            expect(String(init.body)).toContain("submit=true");
            return Response.json({ id: "dp_test", status: "under_review" });
          }
          preflightChecks++;
          return Response.json({
            id: "dp_test",
            charge: "ch_1",
            status: "needs_response",
            amount: 900,
            currency: "usd",
            reason: "fraudulent",
            evidence_details: { has_evidence: staged, submission_count: 0, due_by: 2100000000 },
          });
        }
        if (path.startsWith("/v1/charges/"))
          return Response.json({
            id: path.split("/").at(-1),
            payment_method_details: { card: { three_d_secure: { result: "authenticated" } } },
          });
        if (path === "/v1/checkout/sessions") {
          sessions++;
          expect(String(init?.body)).toContain("price_pro");
          return Response.json({ id: "cs_demo", url: "https://checkout.stripe.com/demo" });
        }
        if (path === "/v1/checkout/sessions/cs_demo")
          return Response.json({ status: "complete", subscription: "sub_demo" });
        expect(path).toBe("/v1/subscriptions/sub_demo");
        // Simulate an account whose pre-Basil default rejects invoice.payments.
        const version = new Headers(init?.headers).get("Stripe-Version") ?? "2024-06-20";
        expect(new URL(String(input)).searchParams.getAll("expand[]")).toContain(
          "latest_invoice.payments",
        );
        if (version !== "2025-09-30.clover")
          return Response.json({ error: "unsupported expansion" }, { status: 400 });
        const price = upgraded ? "price_league" : "price_pro";
        const prorated = upgraded && period.getTime() === Date.parse("2027-02-01");
        const charge = prorated ? "ch_upgrade" : "ch_" + (period.getUTCMonth() + 1);
        return Response.json({
          id: "sub_demo",
          customer: "cus_demo",
          status,
          cancel_at_period_end: false,
          cancel_at: cancelAt,
          items: { data: [{ id: "si_demo", price: { id: price } }] },
          latest_invoice: {
            billing_reason: prorated ? "subscription_update" : "subscription_cycle",
            id: prorated ? "in_upgrade" : "in_" + period.getTime(),
            amount_paid: prorated ? 1500 : upgraded ? 2900 : 900,
            payments: {
              data: [
                {
                  status: "paid",
                  payment: { charge },
                },
              ],
            },
            currency: "usd",
            status: "paid",
            status_transitions: { paid_at: now.getTime() / 1000 },
            lines: {
              data: [
                {
                  period: { end: Date.parse("2026-12-01T00:00:00Z") / 1000 },
                  parent: {
                    subscription_item_details: { subscription_item: "si_demo", proration: true },
                  },
                  pricing: { price_details: { price: "price_pro" } },
                },
                {
                  period: { end: period.getTime() / 1000 },
                  parent: {
                    subscription_item_details: {
                      subscription_item: "si_demo",
                      proration: prorated,
                    },
                  },
                  pricing: { price_details: { price } },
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
    const created = await app.request("/v1/organizations", {
      method: "POST",
      headers: serviceHeaders("organizer"),
      body: JSON.stringify({ name: "Liga Online", timeZone: "UTC" }),
    });
    const { organizationId } = await parseResponse(createOrganizationResponseSchema, created);
    const path = "/v1/organizations/" + organizationId + "/billing/";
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
    const checkout = {
      action: "checkout",
      accepted: true,
      locale: "es",
      version: CHECKOUT_VERSION,
      country: "PE",
      plan: "pro",
    };
    expect((await post({ ...checkout, accepted: false })).status).toBe(400);
    expect((await post({ ...checkout, version: "2026-12-15" })).status).toBe(409);
    expect((await post(checkout, "outsider")).status).toBe(403);
    expect((await post({ ...checkout, price: 1 })).status).toBe(400);
    expect((await post({ ...checkout, country: "US" })).status).toBe(503);
    await isolated.pool.query(
      "UPDATE actor_contact_profiles SET email_verified=false WHERE actor_id='organizer'",
    );
    expect((await post(checkout)).status).toBe(400);
    expect(sessions).toBe(0);
    await isolated.pool.query(
      "UPDATE actor_contact_profiles SET email_verified=true WHERE actor_id='organizer'",
    );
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
    const signature = stripeSignature(body, time, "secret");
    const hook = (value: string) =>
      app.request("/v1/billing/webhooks/stripe", {
        method: "POST",
        body: value,
        headers: { "stripe-signature": signature },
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
    await isolated.pool.query(
      "INSERT INTO billing_quota_consumptions VALUES ($1,'provider_sync_jobs','test-usage','2026-12','2026-12-02')",
      [organizationId],
    );
    await expect(
      isolated.pool.query("UPDATE billing_purchase_consents SET version='wrong'"),
    ).rejects.toThrow("append only");
    await isolated.pool.query(
      "UPDATE billing_communications SET next_attempt=now()+interval '1 day' WHERE kind='reminder'",
    );
    const sender = new InMemoryEmailSender();
    const dispatch = () =>
      dispatchBillingMail(isolated.pool, sender, (actor) =>
        verifiedActorEmail(isolated.pool, actor),
      );
    await dispatch();
    await dispatch();
    expect(sender.outbox).toHaveLength(1);
    expect(sender.outbox[0]?.to).toBe("test@example.org");
    await expect(
      isolated.pool.query("UPDATE billing_communications SET body='forged'"),
    ).rejects.toThrow("immutable");
    await expect(isolated.pool.query("UPDATE billing_receipts SET amount=1")).rejects.toThrow(
      "append only",
    );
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
    // Flexible portal cancellation sets cancel_at alone. Keep access until the paid period ends.
    const queued = async () =>
      (
        await isolated.pool.query(
          `SELECT kind, obsolete FROM billing_communications WHERE order_id=$1
       AND kind IN ('cancel','reminder') AND accepted_at IS NULL ORDER BY kind, scheduled_at`,
          [orderId],
        )
      ).rows;
    expect(await queued()).toContainEqual({ kind: "reminder", obsolete: false });
    cancelAt = period.getTime() / 1000;
    await refresh();
    await refresh();
    expect((await read()).order).toMatchObject({
      phase: "active",
      ending: true,
      paidUntil: period.toISOString(),
    });
    expect(await queued()).toEqual([
      { kind: "cancel", obsolete: false },
      { kind: "reminder", obsolete: true },
      { kind: "reminder", obsolete: true },
    ]);
    // Reactivating before delivery must suppress the pending cancellation.
    await isolated.pool.query(
      "UPDATE billing_communications SET next_attempt=now()+interval '1 day' WHERE kind='reminder' AND order_id=$1",
      [orderId],
    );
    cancelAt = null;
    await refresh();
    expect((await read()).order?.ending).toBe(false);
    expect(await queued()).toEqual([
      { kind: "cancel", obsolete: true },
      { kind: "reminder", obsolete: true },
      { kind: "reminder", obsolete: false },
    ]);
    await dispatch();
    const cancellations = () =>
      sender.outbox.filter((m) => m.subject === "Futrob · Cancelación confirmada");
    expect(cancellations()).toHaveLength(0);
    // The portal can also reactivate while the dispatcher checks the address.
    cancelAt = period.getTime() / 1000;
    await refresh();
    await dispatchBillingMail(isolated.pool, sender, async (actor) => {
      cancelAt = null;
      await refresh();
      return verifiedActorEmail(isolated.pool, actor);
    });
    expect((await read()).order?.ending).toBe(false);
    expect(cancellations()).toHaveLength(0);
    // Same-cycle upgrade after reactivation must replace both Pro notices with League notices.
    upgraded = true;
    await refresh();
    expect(await plan()).toBe("league");
    const pendingNotices = async () =>
      (
        await isolated.pool.query(
          `SELECT kind,body FROM billing_communications WHERE order_id=$1
       AND kind IN ('cancel','reminder') AND NOT obsolete AND accepted_at IS NULL`,
          [orderId],
        )
      ).rows;
    expect(await pendingNotices()).toEqual([
      { kind: "reminder", body: expect.stringContaining("Futrob Liga") },
    ]);
    cancelAt = period.getTime() / 1000;
    await refresh();
    expect(await pendingNotices()).toEqual([
      { kind: "cancel", body: expect.stringContaining("Futrob Liga") },
    ]);
    await dispatch();
    expect(cancellations()).toHaveLength(1);
    expect(cancellations()[0]?.text).toContain("Futrob Liga");
    expect(cancellations()[0]?.text).toContain("Se desactivó la renovación automática.");
    // Each actual cancellation gets its own delivery, even for the same period and plan.
    cancelAt = null;
    await refresh();
    expect((await read()).order?.ending).toBe(false);
    cancelAt = period.getTime() / 1000;
    await refresh();
    await refresh();
    expect(await pendingNotices()).toEqual([
      { kind: "cancel", body: expect.stringContaining("Futrob Liga") },
    ]);
    await dispatch();
    await refresh();
    await dispatch();
    expect(cancellations()).toHaveLength(2);
    expect(cancellations()[1]?.idempotencyKey).not.toBe(cancellations()[0]?.idempotencyKey);
    expect(cancellations()[1]?.text).toContain("Se desactivó la renovación automática.");
    // Renewal and a new cancellation may both happen before the next sync.
    // Leave March's notice pending and verify April supersedes it exactly once.
    const pendingCancellationIds = async () =>
      (
        await isolated.pool.query<{ id: string }>(
          "SELECT id FROM billing_communications WHERE order_id=$1 AND kind='cancel' AND NOT obsolete AND accepted_at IS NULL",
          [orderId],
        )
      ).rows.map((item) => item.id);
    let previousIds: string[] = [];
    for (const end of ["2027-03-01", "2027-04-01"]) {
      now = period;
      period = new Date(end);
      cancelAt = period.getTime() / 1000;
      await refresh();
      const ids = await pendingCancellationIds();
      expect(ids).toHaveLength(1);
      expect(ids).not.toEqual(previousIds);
      await refresh();
      expect(await pendingCancellationIds()).toEqual(ids);
      expect((await read()).order).toMatchObject({ ending: true, paidUntil: period.toISOString() });
      previousIds = ids;
    }
    await dispatch();
    await dispatch();
    expect(cancellations()).toHaveLength(3);
    now = new Date(period.getTime() - 1000);
    expect(await plan()).toBe("league");
    upgraded = false;
    period = new Date("2027-01-01T00:00:00Z");
    expect((await post({ action: "refresh", orderId })).status).toBe(409);
    expect(await plan()).toBe("league");
    now = new Date("2027-04-01T00:00:00Z");
    status = "canceled";
    await refresh();
    expect((await read()).order).toBeNull();
    expect(await plan()).toBe("free");
    expect((await read()).receipts).toHaveLength(5);
    await dispatch();
    expect(cancellations()[3]?.text).toContain("La suscripción ha finalizado.");
    expect(cancellations()).toHaveLength(4);
    expect(sender.outbox.filter((m) => m.subject === "Futrob · Pago confirmado")).toHaveLength(5);
    expect(sender.outbox).toHaveLength(9);
    await modules.authorization.bootstrapInitialSuperuser(asActorId("admin"));
    const admin = (command: unknown, actor = "admin") =>
      app.request("/v1/billing/disputes", {
        method: "POST",
        headers: serviceHeaders(actor),
        body: JSON.stringify(command),
      });
    const result = async (command: unknown) =>
      parseResponse(disputeResultSchema, await admin(command));
    const key = { provider: "stripe", externalId: "dp_test" };
    const notice = {
      type: "charge.dispute.created",
      id: "evt_dp",
      created: now.getTime() / 1000,
      data: {
        object: {
          id: key.externalId,
          charge: "ch_1",
          status: "needs_response",
          amount: 900,
          currency: "usd",
          reason: "fraudulent",
          evidence_details: { due_by: 2100000000 },
        },
      },
    };
    const sendNotice = async (event: typeof notice) => {
      const payload = JSON.stringify(event);
      const when = now.getTime() / 1000;
      const response = await app.request("/v1/billing/webhooks/stripe", {
        method: "POST",
        body: payload,
        headers: { "stripe-signature": stripeSignature(payload, when, "secret") },
      });
      expect(response.status).toBe(204);
    };
    // An inquiry and a formal dispute may concern exactly the same charge.
    await sendNotice({
      ...notice,
      id: "evt_inquiry",
      created: notice.created - 60,
      data: { object: { ...notice.data.object, status: "warning_needs_response" } },
    });
    const inquiry = await result({ ...key, action: "report" });
    if (inquiry.kind !== "report") throw new Error("Missing inquiry");
    expect(inquiry.text).toContain("warning_needs_response");
    expect(inquiry.text).toContain("test@example.org");
    expect(inquiry.canSubmit).toBe(false);
    expect(
      (await admin({ ...key, action: "submit", digest: inquiry.digest, approved: true })).status,
    ).toBe(409);
    expect(preflightChecks).toBe(0);
    expect(submissions).toBe(0);
    await sendNotice(notice);
    await sendNotice(notice);
    expect((await admin({ action: "list" }, "organizer")).status).toBe(403);
    expect((await admin({ ...key, action: "pdf" }, "outsider")).status).toBe(403);
    expect(await result({ action: "list" })).toMatchObject({
      cases: [{ externalId: "dp_test", status: "open" }],
    });
    const report = await result({ ...key, action: "report" });
    if (report.kind !== "report") throw new Error("Missing report");
    expect(report.text).toContain("test@example.org");
    expect(report.text).toContain("authenticated");
    expect(report.text).toContain("automatic jobs) 1");
    expect(report.text).not.toContain("tkn_");
    expect(report.canSubmit).toBe(true);
    const pdf = await result({ ...key, action: "pdf" });
    if (pdf.kind !== "pdf") throw new Error("Missing PDF");
    expect(Buffer.from(pdf.base64, "base64").subarray(0, 5).toString()).toBe("%PDF-");
    const submit = { action: "submit", ...key, digest: report.digest, approved: true };
    expect((await admin({ ...submit, approved: false })).status).toBe(400);
    await result({ ...key, action: "note", detail: "Customer support ticket 123" });
    expect((await admin(submit)).status).toBe(409);
    const changed = await result({ ...key, action: "report" });
    if (changed.kind !== "report") throw new Error("Missing report");
    expect((await admin({ ...submit, digest: changed.digest })).status).toBe(503);
    expect(submissions).toBe(0);
    staged = false;
    expect((await admin({ ...submit, digest: changed.digest })).status).toBe(200);
    expect((await admin({ ...submit, digest: changed.digest })).status).toBe(409);
    expect(submissions).toBe(1);
    const snapshot = await isolated.pool.query(
      "SELECT detail::jsonb AS snapshot FROM billing_dispute_evidence WHERE kind='submission_requested'",
    );
    expect(snapshot.rows[0].snapshot).toEqual({ text: changed.text, digest: changed.digest });
    // A new appeal deadline needs attention even after the original response was sent.
    const due = notice.created + 3600;
    await sendNotice({
      ...notice,
      type: "charge.dispute.updated",
      id: "evt_appeal",
      created: notice.created + 1,
      data: {
        object: {
          ...notice.data.object,
          status: "appeal_needs_response",
          evidence_details: { due_by: due },
        },
      },
    });
    expect(await result({ action: "list" })).toMatchObject({
      cases: [
        {
          externalId: key.externalId,
          status: "open",
          submitted: false,
          deadline: new Date(due * 1000).toISOString(),
        },
      ],
    });
    const appeal = await result({ ...key, action: "report" });
    if (appeal.kind !== "report") throw new Error("Missing appeal");
    expect(appeal.text).toContain("appeal_needs_response");
    expect(appeal.canSubmit).toBe(false);
    const checks = preflightChecks;
    expect((await admin({ ...submit, digest: appeal.digest })).status).toBe(409);
    expect(preflightChecks).toBe(checks);
    expect(submissions).toBe(1);
    // A prior partial refund does not cover a dispute for the remaining balance.
    const record = {
      action: "record",
      provider: "stripe",
      externalId: "refund1",
      reason: "refund",
      reference: "in_" + period.getTime(),
      amount: 900,
      currency: "USD",
      status: "refund",
    };
    const remaining = { ...key, externalId: "dp_balance" };
    const refund = (id: string, amount: number, status: string) =>
      sendNotice({
        ...notice,
        id: "evt_" + id + "_" + status,
        type: "refund.created",
        created: notice.created - 60,
        data: { object: { ...notice.data.object, id, charge: "ch_2", amount, status } },
      });
    const manualRefund = {
      ...record,
      externalId: "internal_refund",
      amount: 500,
      reference: "in_" + Date.parse("2027-02-01"),
    };
    expect((await admin(manualRefund)).status).toBe(200);
    await refund("re_first", 500, "succeeded");
    await refund("re_first", 500, "succeeded");
    await refund("re_failed", 400, "failed");
    await sendNotice({
      ...notice,
      id: "evt_balance",
      data: {
        object: { ...notice.data.object, id: remaining.externalId, charge: "ch_2", amount: 400 },
      },
    });
    const partial = await result({ ...remaining, action: "report" });
    if (partial.kind !== "report") throw new Error("Missing partial refund");
    expect(partial.text).toContain("re_first succeeded 500 USD");
    expect(partial.text).toContain("internal_refund recorded 500 USD (minor units) / manual");
    expect(partial.recommendation).not.toBe("refunded");
    expect(partial.canSubmit).toBe(true);
    await refund("re_second", 400, "succeeded");
    // A later operator note with the same ID must not replace the signed outcome.
    expect((await admin({ ...manualRefund, externalId: "re_second", amount: 400 })).status).toBe(
      200,
    );
    expect(await result({ ...remaining, action: "report" })).toMatchObject({
      recommendation: "refunded",
      canSubmit: false,
    });
    expect(
      (await admin({ ...remaining, action: "submit", digest: partial.digest, approved: true }))
        .status,
    ).toBe(409);
    expect(submissions).toBe(1);
    expect((await admin({ ...record, reference: "unknown" })).status).toBe(409);
    expect((await admin(record)).status).toBe(200);
    const unverified = await result({ ...key, action: "report" });
    if (unverified.kind !== "report") throw new Error("Missing manual refund");
    expect(unverified.recommendation).not.toBe("refunded");
    expect(unverified.text).toContain("refund1 recorded 900 USD (minor units) / manual");
    await sendNotice({
      ...notice,
      type: "refund.created",
      id: "evt_total",
      data: { object: { ...notice.data.object, id: "refund1", status: "succeeded" } },
    });
    expect(await result({ ...key, action: "report" })).toMatchObject({
      recommendation: "refunded",
      canSubmit: false,
    });
    await purgeOldEvidence(isolated.pool);
    expect(
      (await isolated.pool.query("SELECT order_id FROM billing_purchase_consents")).rowCount,
    ).toBe(1);
  });

  it("retains signed Paddle adjustments received before payment and ignores replays and stale warnings", async () => {
    const verify = signedNotification("paddle", "test-secret");
    const now = new Date("2026-12-01T00:00:00Z");
    const time = now.getTime() / 1000;
    for (const action of [
      "chargeback_reverse",
      "chargeback_warning",
      "chargeback_reverse",
      "refund",
    ]) {
      const payload = JSON.stringify({
        event_type: "adjustment.created",
        event_id: "evt_" + action,
        occurred_at: action === "chargeback_warning" ? "2026-11-27T00:00:00Z" : now.toISOString(),
        data: {
          id: "adj_" + action,
          transaction_id: "txn_test",
          action,
          status: "approved",
          currency_code: "USD",
          totals: { total: "900" },
        },
      });
      const mac = createHmac("sha256", "test-secret")
        .update(time + ":" + payload)
        .digest("hex");
      const signature = "ts=" + time + ";h1=" + mac;
      expect(verify(payload + " ", signature, now)).toBeNull();
      const result = verify(payload, signature, now);
      if (!result?.notice) throw new Error("Missing signed adjustment");
      await recordNotice(isolated.pool, result.notice);
    }
    expect(
      (
        await isolated.pool.query(
          "SELECT status,receipt FROM billing_current_disputes WHERE provider='paddle'",
        )
      ).rows,
    ).toEqual([{ status: "won", receipt: null }]);
    expect(
      (await isolated.pool.query("SELECT event_id FROM billing_disputes WHERE provider='paddle'"))
        .rowCount,
    ).toBe(2);
    expect(
      (await isolated.pool.query("SELECT reference FROM billing_refunds WHERE provider='paddle'"))
        .rows,
    ).toEqual([{ reference: "txn_test" }]);
  });

  it("preserves aged evidence during an open case, then removes identifying data while keeping receipts", async () => {
    const { app } = buildAppWithModules(stubFetch, [], { pool: isolated.pool });
    const response = await app.request("/v1/organizations", {
      method: "POST",
      headers: serviceHeaders("organizer"),
      body: JSON.stringify({ name: "Archived league", timeZone: "UTC" }),
    });
    const { organizationId } = await parseResponse(createOrganizationResponseSchema, response);
    await isolated.pool.query(
      `INSERT INTO billing_orders(id,organization_id,provider,country,plan_key,price_id,phase,created_at)
    VALUES ('historic',$1,'culqi','PE','pro','plan','closed',now()-interval '600 days')`,
      [organizationId],
    );
    await isolated.pool
      .query(`INSERT INTO billing_purchase_consents(order_id,actor_id,verified_email,locale,version,disclosure,plan_key,price_id,amount,currency,accepted_at)
    VALUES('historic','organizer','test@example.org','es','v1','accepted','pro','plan',900,'USD',now()-interval '600 days');
    INSERT INTO billing_receipts VALUES('historic','ref',900,'USD',now()-interval '600 days');
    INSERT INTO billing_payment_evidence(order_id,reference,provider,plan_key,price_id,paid_until) VALUES('historic','ref','culqi','pro','plan',now()-interval '570 days');
    INSERT INTO billing_communications(id,order_id,kind,subject,body,accepted_at,provider_message_id) VALUES('history','historic','receipt','receipt','paid',now()-interval '1 hour','id1');
    INSERT INTO billing_disputes(provider,external_id,event_id,reference,created_at,amount,currency,reason,status,actor_id)
    VALUES('culqi','case','one','ref',now()-interval '1 day',900,'USD','support','open','admin')`);
    await observeBillingMail(isolated.pool, async (id) => (id === "id1" ? "delivered" : null));
    await purgeOldEvidence(isolated.pool);
    expect(
      (
        await isolated.pool.query(
          "SELECT event FROM billing_delivery_observations WHERE communication_id='history'",
        )
      ).rows,
    ).toEqual([{ event: "delivered" }]);
    await isolated.pool
      .query(`INSERT INTO billing_disputes(provider,external_id,event_id,reference,created_at,amount,currency,reason,status,actor_id)
    VALUES('culqi','case','two','ref',now(),900,'USD','support','won','admin')`);
    await purgeOldEvidence(isolated.pool);
    expect(
      (
        await isolated.pool.query(
          "SELECT order_id FROM billing_purchase_consents WHERE order_id='historic'",
        )
      ).rowCount,
    ).toBe(0);
    expect(
      (await isolated.pool.query("SELECT order_id FROM billing_receipts WHERE order_id='historic'"))
        .rowCount,
    ).toBe(1);
  });

  it("accepts a Stripe renewal settled by credit only after a paid subscription", async () => {
    let now = new Date("2026-12-01T00:00:00Z");
    let first = true;
    let cash = false;
    let balance = -1200;
    let price = "price_league";
    const provider = stripe(
      async () =>
        Response.json({
          id: "sub_credit",
          customer: "cus_credit",
          status: "active",
          cancel_at_period_end: false,
          items: { data: [{ id: "si_credit", price: { id: price } }] },
          latest_invoice: {
            id: first ? "in_first" : "in_renewal",
            billing_reason: "subscription_cycle",
            status: "paid",
            currency: "usd",
            amount_paid: cash ? 2900 : 0,
            amount_due: cash ? 2900 : 0,
            total: cash ? 2900 : 900,
            starting_balance: cash ? 0 : balance,
            ending_balance: cash ? 0 : -300,
            status_transitions: { paid_at: now.getTime() / 1000 },
            lines: {
              data: [
                {
                  subscription_item: "si_credit",
                  proration: false,
                  price: { id: price },
                  period: { end: Date.parse(first ? "2027-01-01" : "2027-02-01") / 1000 },
                },
              ],
            },
          },
        }),
      "https://futrob.test",
      { pro: "price_pro", league: "price_league" },
      "test",
      "hook",
    );
    const { app } = buildAppWithModules(stubFetch, [], {
      pool: isolated.pool,
      clock: { now: () => now },
      payments: { routes: { PE: "stripe" }, providers: { stripe: provider } },
    });
    const headers = serviceHeaders("outsider");
    const created = await app.request("/v1/organizations", {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "Credit League", timeZone: "UTC" }),
    });
    const { organizationId } = await parseResponse(createOrganizationResponseSchema, created);
    await isolated.pool.query(
      `INSERT INTO billing_orders(id,organization_id,provider,country,plan_key,price_id,phase,subscription_id)
       VALUES('order_credit',$1,'stripe','PE','league','price_league','pending','sub_credit')`,
      [organizationId],
    );
    const path = "/v1/organizations/" + organizationId + "/billing/";
    const post = (body: unknown) =>
      app.request(path + "payments", { method: "POST", headers, body: JSON.stringify(body) });
    const refresh = async () => (await post({ action: "refresh", orderId: "order_credit" })).status;
    expect(await refresh()).toBe(409);
    cash = true;
    expect(await refresh()).toBe(200);
    first = false;
    cash = false;
    now = new Date("2027-01-01T00:00:00Z");
    price = "unknown";
    expect(await refresh()).toBe(409);
    price = "price_pro";
    balance = 0;
    expect(await refresh()).toBe(409);
    balance = -1200;
    expect(await refresh()).toBe(200);
    expect(await refresh()).toBe(200);
    const current = await parseResponse(
      paymentStatusSchema,
      await post({ action: "status", country: "PE" }),
    );
    expect(current.order).toMatchObject({ plan: "pro", paidUntil: "2027-02-01T00:00:00.000Z" });
    expect(current.receipts).toHaveLength(2);
    expect(current.receipts).toContainEqual(
      expect.objectContaining({ reference: "in_renewal", amount: 0 }),
    );
    now = new Date("2027-01-10T00:00:00Z");
    const plan = await parseResponse(
      getOrganizationPlanResponseSchema,
      await app.request(path + "plan", { headers }),
    );
    expect(plan.plan.key).toBe("pro");
    expect(plan.recentChanges.map((entry) => entry.changedByActorId)).toEqual([
      "system:billing",
      "system:billing",
    ]);
    expect(
      (
        await isolated.pool.query(
          "SELECT changed_by_actor_id FROM billing_plan_changes WHERE organization_id=$1",
          [organizationId],
        )
      ).rows,
    ).toEqual([{ changed_by_actor_id: null }, { changed_by_actor_id: null }]);
  });

  it("accepts a Paddle renewal settled by credit only after a paid subscription", async () => {
    let now = new Date("2026-12-01T00:00:00Z");
    let transaction = {
      id: "txn_first",
      origin: "web",
      ends: "2027-01-01T00:00:00Z",
      totals: { total: "2900", credit: "2900", grand_total: "0" },
    };
    const provider = paddle(
      async (input) => {
        const path = new URL(String(input)).pathname;
        if (path === "/subscriptions/sub_credit")
          return Response.json({
            data: {
              id: "sub_credit",
              customer_id: "ctm_credit",
              status: "active",
              scheduled_change: null,
            },
          });
        if (path === "/transactions")
          return Response.json({
            data: [
              {
                id: transaction.id,
                subscription_id: "sub_credit",
                origin: transaction.origin,
                currency_code: "USD",
                billing_period: { ends_at: transaction.ends },
                billed_at: now.toISOString(),
                items: [{ price: { id: "pri_league" } }],
                details: { totals: transaction.totals },
              },
            ],
          });
        throw new Error("Unexpected Paddle request " + path);
      },
      { pro: "pri_pro", league: "pri_league" },
      "key",
      "hook",
      true,
      "test_token",
    );
    const { app } = buildAppWithModules(stubFetch, [], {
      pool: isolated.pool,
      clock: { now: () => now },
      payments: { routes: { PE: "paddle" }, providers: { paddle: provider } },
    });
    const headers = serviceHeaders("outsider");
    const created = await app.request("/v1/organizations", {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "Paddle Credit League", timeZone: "UTC" }),
    });
    const { organizationId } = await parseResponse(createOrganizationResponseSchema, created);
    await isolated.pool.query(
      `INSERT INTO billing_orders(id,organization_id,provider,country,plan_key,price_id,phase,subscription_id)
       VALUES('order_paddle_credit',$1,'paddle','PE','league','pri_league','pending','sub_credit')`,
      [organizationId],
    );
    const path = "/v1/organizations/" + organizationId + "/billing/";
    const post = (body: unknown) =>
      app.request(path + "payments", { method: "POST", headers, body: JSON.stringify(body) });
    const refresh = async () =>
      (await post({ action: "refresh", orderId: "order_paddle_credit" })).status;
    // The first payment must collect money, even when credit covers it.
    expect(await refresh()).toBe(409);
    transaction = { ...transaction, totals: { total: "2900", credit: "0", grand_total: "2900" } };
    expect(await refresh()).toBe(200);
    now = new Date("2027-01-01T00:00:00Z");
    // A zero transaction without credit evidence is not a paid renewal.
    transaction = {
      id: "txn_card",
      origin: "subscription_payment_method_change",
      ends: "2027-02-01T00:00:00Z",
      totals: { total: "0", credit: "0", grand_total: "0" },
    };
    expect(await refresh()).toBe(409);
    transaction = {
      id: "txn_renewal",
      origin: "subscription_recurring",
      ends: "2027-02-01T00:00:00Z",
      totals: { total: "2900", credit: "2900", grand_total: "0" },
    };
    expect(await refresh()).toBe(200);
    expect(await refresh()).toBe(200);
    const current = await parseResponse(
      paymentStatusSchema,
      await post({ action: "status", country: "PE" }),
    );
    expect(current.order).toMatchObject({ plan: "league", paidUntil: "2027-02-01T00:00:00.000Z" });
    expect(current.receipts).toHaveLength(2);
    expect(current.receipts).toContainEqual(
      expect.objectContaining({ reference: "txn_renewal", amount: 0 }),
    );
    now = new Date("2027-01-10T00:00:00Z");
    const plan = await parseResponse(
      getOrganizationPlanResponseSchema,
      await app.request(path + "plan", { headers }),
    );
    expect(plan.plan.key).toBe("league");
  });
});
