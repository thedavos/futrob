import { CHECKOUT_VERSION } from "@futrob/billing";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { createOrganizationResponseSchema, paymentStatusSchema } from "@futrob/api-contracts";
import { asActorId, asOrganizationId } from "@futrob/shared-kernel";
import { verifiedActorEmail } from "@/adapters/identity/actor-contact.reader.ts";
import { InMemoryEmailSender } from "@/adapters/notifications/in-memory-email-sender.ts";
import { buildAppWithModules, serviceHeaders, stubFetch } from "@/http/http-app.harness.ts";
import { parseResponse } from "@/http/parse-response.ts";
import {
  createIsolatedSchema,
  migrateIsolatedSchema,
  type IsolatedSchema,
} from "@/testing/isolated-schema.ts";
import { deferred } from "@/testing/deferred.ts";
import { seedActors } from "@/testing/seed-actors.ts";
import { paddle } from "./paddle.ts";
import { dispatchBillingMail } from "./communications.ts";
import { PostgresPaymentStore } from "./store.ts";

const db = process.env.TEST_DATABASE_URL;
describe.skipIf(!db)("billing privacy", () => {
  let isolated: IsolatedSchema;
  beforeAll(async () => {
    isolated = await createIsolatedSchema(db!, "billing_privacy");
    await migrateIsolatedSchema(isolated.pool);
    await seedActors(isolated.pool, "first", "second", "buyer");
  });
  afterAll(async () => {
    await isolated?.drop();
  });

  it("isolates Player Plus checkout, renewal, receipts and cancellation by account", async ({
    onTestFinished,
  }) => {
    const personal = await createIsolatedSchema(db!, "personal_payments");
    onTestFinished(() => personal.drop());
    const { pool } = personal;
    await migrateIsolatedSchema(pool);
    await seedActors(pool, "plus-buyer", "other-player", "deleting-player");
    await pool.query(
      "INSERT INTO actor_contact_profiles(actor_id,display_name,email,email_verified,updated_at) VALUES('plus-buyer','Test','plus@example.org',true,now())",
    );
    let now = new Date("2026-12-01");
    let closed = false;
    let price = "plus";
    let storeStatus = { active: false, renewalPending: false };
    let checkoutSessions = 0;
    let pauseNextLookup: (() => Promise<void>) | undefined;
    // Fill all but one slot of this isolated pool. Even a slow store must leave
    // the last connection available to an unrelated read.
    async function duringLookup(
      start: () => Response | Promise<Response>,
      run: () => Promise<void>,
    ) {
      const checking = deferred();
      const finish = deferred();
      pauseNextLookup = () => {
        checking.resolve();
        return finish.promise;
      };
      const pending = start();
      await checking.promise;
      const busy = await Promise.all(
        Array.from({ length: pool.options.max - 1 }, () => pool.connect()),
      );
      try {
        expect(pool.totalCount - pool.idleCount).toBeLessThan(pool.options.max);
        const read = await pool.query("SELECT id FROM actors WHERE id='other-player'");
        expect(read.rows).toHaveLength(1);
        await run();
      } finally {
        for (const client of busy) client.release();
        finish.resolve();
        await pending;
      }
      return pending;
    }
    let period = new Date("2027-01-01");
    const { app, modules } = buildAppWithModules(stubFetch, [], {
      pool,
      clock: { now: () => now },
      mobileStore: {
        sandbox: true,
        status: async () => {
          const snapshot = storeStatus;
          const pause = pauseNextLookup;
          pauseNextLookup = undefined;
          await pause?.();
          return snapshot;
        },
      },
      payments: {
        routes: { PE: "culqi" },
        providers: {
          culqi: {
            key: "culqi",
            prices: { pro: "pro", league: "league", player_premium: "plus" },
            async createCheckoutSession(o) {
              checkoutSessions++;
              expect(o.subject).toEqual({ type: "actor", actorId: "plus-buyer" });
              expect(o.price).toBe("plus");
              return {
                url: null,
                checkout: null,
                subscription: "sub_personal",
                customer: "customer",
              };
            },
            async inspect() {
              return {
                phase: "active",
                subscription: "sub_personal",
                price,
                paidUntil: period,
                receipt: {
                  amount: 300,
                  currency: "USD",
                  paidAt: now,
                  reference: period.toISOString(),
                },
              };
            },
            async cancel() {
              closed = true;
            },
          },
        },
      },
    });
    const path = "/v1/players/me/plan";
    const post = (body: unknown, actor = "plus-buyer") =>
      app.request(path, {
        method: "POST",
        headers: serviceHeaders(actor),
        body: JSON.stringify(body),
      });
    const read = async (actor = "plus-buyer") =>
      (await post({ action: "status", country: "PE" }, actor)).json();
    const active = async () =>
      (await (await app.request(path, { headers: serviceHeaders("plus-buyer") })).json()).active;
    const blockers = async () =>
      (
        await (
          await app.request("/v1/identity/account/deletion", {
            headers: serviceHeaders("plus-buyer"),
          })
        ).json()
      ).blockers;
    const checkout = {
      action: "checkout",
      country: "PE",
      plan: "player_premium",
      accepted: true,
      locale: "en",
      version: CHECKOUT_VERSION,
      card: {
        token: "tkn_test_example",
        accepted: true,
        email: "plus@example.org",
        first_name: "Alex",
        last_name: "Test",
        address: "Test street",
        address_city: "Lima",
        phone_number: "12345678",
      },
    };
    expect((await post(checkout, "other-player")).status).toBe(400);
    expect((await post({ ...checkout, accepted: false })).status).toBe(400);
    expect((await post({ ...checkout, version: "old" })).status).toBe(409);
    expect((await post({ action: "startTrial" })).status).toBe(400);
    expect(await active()).toBe(false);
    const openStore = async () =>
      (
        await app.request(path + "/store", {
          method: "POST",
          headers: serviceHeaders("plus-buyer"),
        })
      ).json();
    expect(await openStore()).toMatchObject({ canPurchase: true });
    storeStatus = { active: true, renewalPending: false };
    expect(await blockers()).toEqual([]);
    expect((await post(checkout)).status).toBe(409);
    expect(await active()).toBe(true);
    // A paused subscription will resume billing, but grants no access during the pause.
    storeStatus = { active: false, renewalPending: true };
    expect(await active()).toBe(false);
    expect(await openStore()).toMatchObject({ active: false, canPurchase: false });
    expect((await post(checkout)).status).toBe(409);
    expect((await read()).order).toBeNull();
    expect(checkoutSessions).toBe(0);

    storeStatus = { active: false, renewalPending: false };
    expect(await openStore()).toMatchObject({ canPurchase: true });
    const native = (body: unknown, actor = "plus-buyer") =>
      app.request(path + "/store", {
        method: "PUT",
        headers: serviceHeaders(actor),
        body: JSON.stringify(body),
      });
    const reserve = () => native({ action: "reserve" });
    const firstAttempt = { action: "reserve", attemptId: crypto.randomUUID() };
    const deleting = await duringLookup(
      () => native({ action: "reserve" }, "deleting-player"),
      async () => {
        await pool.query(
          "UPDATE actors SET deletion_requested_at=now(), deletion_scheduled_for=now() WHERE id='deleting-player'",
        );
      },
    );
    expect(deleting.status).toBe(409);
    const changedCustomer = await duringLookup(reserve, async () => {
      await pool.query(
        "UPDATE billing_player_plus_preferences SET store_customer_id=$1 WHERE actor_id='plus-buyer'",
        [crypto.randomUUID()],
      );
    });
    expect(changedCustomer.status).toBe(409);
    // Freeze a Free response while a paywall restores access and releases its lease.
    // Also cover a complete reserve/release cycle inside the lookup (both reads see no lease).
    for (const alreadyOpen of [true, false]) {
      const existing = alreadyOpen ? await reserve() : null;
      const stale = await duringLookup(
        () => post(checkout),
        async () => {
          const paywall = existing ?? (await reserve());
          expect(paywall.status).toBe(200);
          const { reservationId } = await paywall.json();
          storeStatus = { active: true, renewalPending: true };
          expect(await active()).toBe(true);
          expect((await native({ action: "release", reservationId })).status).toBe(200);
        },
      );
      expect(stale.status).toBe(409);
      expect(checkoutSessions).toBe(0);
      expect((await read()).order).toBeNull();
      storeStatus = { active: false, renewalPending: false };
      expect(await openStore()).toMatchObject({ canPurchase: true });
    }
    const web = await duringLookup(
      () => post(checkout),
      async () => {
        // Commit the mobile reservation but discard the response, as with a lost connection.
        expect((await native(firstAttempt)).status).toBe(200);
      },
    );
    expect(web.status).toBe(409);
    expect((await native({ action: "reserve", attemptId: crypto.randomUUID() })).status).toBe(409);
    const recovered = await native(firstAttempt);
    expect(recovered.status).toBe(200);
    const { reservationId } = await recovered.json();
    expect(reservationId).toBeTruthy();
    expect((await post(checkout)).status).toBe(409);
    expect((await reserve()).status).toBe(409);
    expect((await native({ action: "release", reservationId }, "other-player")).status).toBe(409);
    expect(await openStore()).toMatchObject({ canPurchase: false });
    expect(checkoutSessions).toBe(0);
    now = new Date("2026-12-01T00:20:00Z");
    expect((await native({ action: "renew", reservationId })).status).toBe(200);
    now = new Date("2026-12-01T00:31:00Z");
    expect((await post(checkout)).status).toBe(409);
    expect((await native({ action: "release", reservationId })).status).toBe(200);
    const second = await (await reserve()).json();
    expect(second.reservationId).not.toBe(reservationId);
    expect((await native({ action: "release", reservationId })).status).toBe(409);
    expect((await post(checkout)).status).toBe(409);
    now = new Date("2026-12-01T01:02:00Z");
    expect((await native({ action: "renew", reservationId: second.reservationId })).status).toBe(
      409,
    );
    const attempts = await Promise.all([post(checkout), post(checkout)]);
    expect(await openStore()).toMatchObject({ active: false, canPurchase: false });
    expect(attempts.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(checkoutSessions).toBe(1);
    expect((await reserve()).status).toBe(409);
    const orderId = (await read()).order.id;
    expect(
      (
        await pool.query(
          "SELECT amount,plan_key FROM billing_purchase_consents WHERE order_id=$1",
          [orderId],
        )
      ).rows,
    ).toEqual([{ amount: 300, plan_key: "player_premium" }]);
    expect(await active()).toBe(false);
    expect(await blockers()).toContainEqual({ kind: "player-subscription" });
    expect((await post({ action: "cancel", orderId }, "other-player")).status).toBe(409);
    expect(closed).toBe(false);
    await pool.query("UPDATE billing_orders SET check_at=now() WHERE id=$1", [orderId]);
    await modules.billing.payments?.reconcile(() => {
      throw new Error("reconciliation failed");
    });
    expect(await active()).toBe(true);
    expect(await read("other-player")).toMatchObject({
      receipts: [],
      order: null,
    });
    const refresh = () => post({ action: "refresh", orderId });
    price = "pro";
    expect((await refresh()).status).toBe(409);
    price = "plus";
    now = new Date("2027-01-08");
    expect(await active()).toBe(false);
    period = new Date("2027-02-01");
    expect((await refresh()).status).toBe(200);
    expect(await active()).toBe(true);
    expect((await read()).receipts).toHaveLength(2);
    expect((await post({ action: "cancel", orderId })).status).toBe(200);
    expect(closed).toBe(true);
    expect(await active()).toBe(false);
    expect(await blockers()).toEqual([]);
    expect(await read()).toMatchObject({ order: null });
  });
  it("limits management to one subscription even when two organizations share a Paddle customer", async () => {
    const requests: string[] = [];
    let scheduled = false;
    const provider = paddle(
      async (input, init) => {
        const path = new URL(String(input)).pathname;
        requests.push(path);
        if (path === "/subscriptions/sub_first/cancel") {
          expect(init?.method).toBe("POST");
          expect(JSON.parse(String(init?.body))).toEqual({ effective_from: "next_billing_period" });
          scheduled = true;
          return Response.json({ data: {} });
        }
        if (path === "/subscriptions/sub_first")
          return Response.json({
            data: {
              id: "sub_first",
              customer_id: "ctm_shared",
              status: "active",
              scheduled_change: scheduled ? { action: "cancel" } : null,
            },
          });
        if (path === "/transactions")
          return Response.json({
            data: [
              {
                id: "txn_first",
                subscription_id: "sub_first",
                currency_code: "USD",
                billing_period: { ends_at: "2027-02-01T00:00:00Z" },
                billed_at: "2027-01-01T00:00:00Z",
                items: [{ price: { id: "pri_pro" } }],
                details: { totals: { grand_total: "900" } },
              },
            ],
          });
        throw new Error("Unexpected customer access");
      },
      { pro: "pri_pro", league: "pri_league" },
      "key",
      "hook",
      true,
      "test_token",
    );
    const { app } = buildAppWithModules(stubFetch, [], {
      pool: isolated.pool,
      payments: { routes: { PE: "paddle" }, providers: { paddle: provider } },
    });
    const setup = async (actor: string) => {
      const response = await app.request("/v1/organizations", {
        method: "POST",
        headers: serviceHeaders(actor),
        body: JSON.stringify({ name: "League " + actor, timeZone: "UTC" }),
      });
      const { organizationId } = await parseResponse(createOrganizationResponseSchema, response);
      await isolated.pool.query(
        `INSERT INTO billing_orders(id,organization_id,provider,country,plan_key,price_id,phase,customer_id,subscription_id,paid_until)
      VALUES($1,$2,'paddle','PE','pro','pri_pro','active','ctm_shared',$3,'2027-02-01')`,
        [actor, organizationId, "sub_" + actor],
      );
      return (body: unknown) =>
        app.request("/v1/organizations/" + organizationId + "/billing/payments", {
          method: "POST",
          headers: serviceHeaders("first"),
          body: JSON.stringify(body),
        });
    };
    const first = await setup("first");
    const second = await setup("second");
    const status = async () =>
      (await parseResponse(paymentStatusSchema, await first({ action: "status", country: "PE" })))
        .order;
    expect(await status()).toMatchObject({ canManage: false, canCancel: true });
    expect((await first({ action: "portal", orderId: "first" })).status).toBe(409);
    expect((await second({ action: "portal", orderId: "second" })).status).toBe(403);
    expect((await first({ action: "cancel", orderId: "second" })).status).toBe(409);
    expect((await second({ action: "cancel", orderId: "second" })).status).toBe(403);
    expect(requests).toEqual([]);
    expect((await first({ action: "cancel", orderId: "first" })).status).toBe(200);
    expect(await status()).toMatchObject({ ending: true, canCancel: false });
    expect(requests).toEqual([
      "/subscriptions/sub_first",
      "/subscriptions/sub_first/cancel",
      "/subscriptions/sub_first",
      "/transactions",
    ]);
    expect(
      (await isolated.pool.query("SELECT ending FROM billing_orders WHERE id='second'")).rows,
    ).toEqual([{ ending: false }]);
  });

  it.each([
    { suffix: "paid_sync", phase: "past_due", synchronous: true },
    { suffix: "paid_async", phase: "past_due", synchronous: false },
    { suffix: "stale_active", phase: "active", synchronous: true },
  ])(
    "immediately stops an overdue Paddle renewal when local state is $phase and synchronous confirmation is $synchronous",
    async ({ suffix, phase, synchronous }) => {
      const calls: string[] = [];
      let canceled = false;
      const provider = paddle(
        async (input, init) => {
          const path = new URL(String(input)).pathname;
          calls.push(path);
          if (path === "/subscriptions/sub_" + suffix + "/cancel") {
            expect(init?.method).toBe("POST");
            expect(JSON.parse(String(init?.body))).toEqual({ effective_from: "immediately" });
            canceled = synchronous;
            return Response.json({ data: {} });
          }
          expect(path).toBe("/subscriptions/sub_" + suffix);
          return Response.json({
            data: {
              id: "sub_" + suffix,
              customer_id: "ctm_late",
              status: canceled ? "canceled" : "past_due",
              scheduled_change: canceled ? null : { action: "cancel" },
            },
          });
        },
        { pro: "pri_pro", league: "pri_league" },
        "key",
        "hook",
        true,
        "test_token",
      );
      const { app } = buildAppWithModules(stubFetch, [], {
        pool: isolated.pool,
        payments: { routes: { PE: "paddle" }, providers: { paddle: provider } },
      });
      const response = await app.request("/v1/organizations", {
        method: "POST",
        headers: serviceHeaders("first"),
        body: JSON.stringify({ name: "Overdue league " + suffix, timeZone: "UTC" }),
      });
      const { organizationId } = await parseResponse(createOrganizationResponseSchema, response);
      await isolated.pool.query(
        `INSERT INTO billing_orders(id,organization_id,provider,country,plan_key,price_id,phase,customer_id,subscription_id,paid_until,ending)
      VALUES($2,$1,'paddle','PE','pro','pri_pro',$4,'ctm_late',$3,'2026-11-01',$5)`,
        [organizationId, suffix, "sub_" + suffix, phase, phase === "past_due"],
      );
      const post = (body: unknown) =>
        app.request("/v1/organizations/" + organizationId + "/billing/payments", {
          method: "POST",
          headers: serviceHeaders("first"),
          body: JSON.stringify(body),
        });
      const status = async () =>
        (await parseResponse(paymentStatusSchema, await post({ action: "status", country: "PE" })))
          .order;
      const cancel = () => post({ action: "cancel", orderId: suffix });
      expect(await status()).toMatchObject({ phase, canCancel: true });
      expect((await cancel()).status).toBe(synchronous ? 200 : 503);
      if (!synchronous) {
        expect(await status()).toMatchObject({ phase: "past_due", ending: false, canCancel: true });
        canceled = true;
        expect((await cancel()).status).toBe(200);
      }
      expect(await status()).toBeNull();
      expect(
        (await isolated.pool.query("SELECT phase FROM billing_orders WHERE id=$1", [suffix])).rows,
      ).toEqual([{ phase: "closed" }]);
      expect(calls.filter((path) => path.endsWith("/cancel"))).toHaveLength(1);
    },
  );

  it("cancels a recovered Paddle transaction with no checkout URL or subscription", async () => {
    const methods: string[] = [];
    const provider = paddle(
      async (input, init) => {
        expect(new URL(String(input)).pathname).toBe("/transactions/txn_recovered");
        methods.push(String(init?.method));
        if (init?.method === "PATCH")
          expect(JSON.parse(String(init.body))).toEqual({ status: "canceled" });
        return Response.json({ data: { status: "canceled", subscription_id: null } });
      },
      { pro: "pri_pro", league: "pri_league" },
      "key",
      "hook",
      true,
      "test_token",
    );
    const { app } = buildAppWithModules(stubFetch, [], {
      pool: isolated.pool,
      payments: { routes: { PE: "paddle" }, providers: { paddle: provider } },
    });
    const response = await app.request("/v1/organizations", {
      method: "POST",
      headers: serviceHeaders("second"),
      body: JSON.stringify({ name: "Recovered league", timeZone: "UTC" }),
    });
    const { organizationId } = await parseResponse(createOrganizationResponseSchema, response);
    await isolated.pool.query(
      `INSERT INTO billing_orders(id,organization_id,provider,country,plan_key,price_id,phase,checkout_id)
     VALUES('recovered',$1,'paddle','PE','pro','pri_pro','pending','txn_recovered')`,
      [organizationId],
    );
    const post = (body: unknown) =>
      app.request("/v1/organizations/" + organizationId + "/billing/payments", {
        method: "POST",
        headers: serviceHeaders("second"),
        body: JSON.stringify(body),
      });
    const status = async () =>
      (await parseResponse(paymentStatusSchema, await post({ action: "status", country: "PE" })))
        .order;
    expect(await status()).toMatchObject({
      phase: "pending",
      url: null,
      canCancel: true,
      paidUntil: null,
    });
    expect((await post({ action: "cancel", orderId: "recovered" })).status).toBe(200);
    expect(await status()).toBeNull();
    expect(methods).toEqual(["PATCH", "GET"]);
  });

  it("suppresses queued and renewal receipts after erasure and preserves the original consent", async () => {
    const { pool } = isolated;
    const { app } = buildAppWithModules(stubFetch, [], { pool });
    const response = await app.request("/v1/organizations", {
      method: "POST",
      headers: serviceHeaders("buyer"),
      body: JSON.stringify({ name: "Active league", timeZone: "UTC" }),
    });
    const { organizationId } = await parseResponse(createOrganizationResponseSchema, response);
    await pool.query(
      `INSERT INTO actor_contact_profiles(actor_id,display_name,email,email_verified,updated_at) VALUES('buyer','Buyer','buyer@example.org',true,now())`,
    );
    const store = new PostgresPaymentStore(pool, (actor) => verifiedActorEmail(pool, actor));
    const buyer = asActorId("buyer");
    const order = {
      id: "paid",
      subject: { type: "organization", organizationId: asOrganizationId(organizationId) },
      provider: "stripe",
      country: "PE",
      plan: "pro",
      price: "pri_pro",
      phase: "active",
      checkout: null,
      subscription: "sub_paid",
      customer: "cus_paid",
      url: null,
      ending: false,
      paidUntil: new Date("2027-01-01"),
    } as const;
    await store.reserve(order, {
      actorId: buyer,
      locale: "es",
      acceptedAt: new Date("2026-12-01"),
    });
    await store.save(order, {
      amount: 900,
      currency: "USD",
      reference: "first",
      paidAt: new Date("2026-12-01"),
    });
    const sender = new InMemoryEmailSender();
    const dispatch = () => dispatchBillingMail(pool, sender, store.verifiedEmail);
    await pool.query(
      "UPDATE actors SET deletion_requested_at=now(),deletion_scheduled_for=now(),deletion_erasure_started_at=now(),deleted_at=now() WHERE id='buyer'",
    );
    expect(await store.verifiedEmail(buyer)).toBeUndefined();
    await pool.query("DELETE FROM actor_contact_profiles WHERE actor_id='buyer'");
    await dispatch();
    expect(sender.outbox).toHaveLength(0);
    await store.save(
      { ...order, paidUntil: new Date("2027-02-01") },
      { amount: 900, currency: "USD", reference: "renewal", paidAt: order.paidUntil },
    );
    await dispatch();
    expect(sender.outbox).toHaveLength(0);
    expect(
      (
        await pool.query(
          "SELECT obsolete FROM billing_communications WHERE order_id='paid' AND kind='receipt'",
        )
      ).rows,
    ).toEqual([{ obsolete: true }, { obsolete: true }]);
    expect(
      (
        await pool.query(
          "SELECT verified_email FROM billing_purchase_consents WHERE order_id='paid'",
        )
      ).rows,
    ).toEqual([{ verified_email: "buyer@example.org" }]);
    expect(await store.current(order.subject)).toMatchObject({
      phase: "active",
      paidUntil: new Date("2027-02-01"),
    });
  });
});
