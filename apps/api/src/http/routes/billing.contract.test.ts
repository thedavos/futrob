import { CHECKOUT_VERSION } from "@futrob/billing";
import {
  playerStoreSchema,
  createOrganizationResponseSchema,
  listPublicPlansResponseSchema,
} from "@futrob/api-contracts";
import { asActorId, asOrganizationId } from "@futrob/shared-kernel";
import { describe, expect, it } from "vite-plus/test";
import { expectMatchesOpenApi } from "@/http/contract/openapi-contract.ts";
import { revenueCatFromEnv } from "@/adapters/billing/revenuecat.ts";
import {
  buildAppWithModules,
  createFetch,
  INTERNAL_JOB_SECRET,
  onboardingCompetition,
  serviceHeaders,
  stubFetch,
} from "@/http/http-app.harness.ts";
import { parseResponse } from "@/http/parse-response.ts";
import { deferred } from "@/testing/deferred.ts";

const ORGANIZER = "actor-billing-organizer";
const SUPERUSER = "actor-billing-superuser";
const OUTSIDER = "actor-billing-outsider";

async function setup(clock?: { now(): Date }) {
  const { app, modules } = buildAppWithModules(stubFetch, [], { clock });
  await modules.organizations.repositories.platformRoles.assignSuperuser({
    actorId: asActorId(SUPERUSER),
    role: "superuser",
    assignedByActorId: asActorId(SUPERUSER),
    createdAt: new Date(),
  });
  const created = await app.request("/v1/organizations", {
    method: "POST",
    headers: serviceHeaders(ORGANIZER),
    body: JSON.stringify({ name: "Liga Billing", timeZone: "UTC" }),
  });
  const { organizationId } = await parseResponse(createOrganizationResponseSchema, created);
  const planPath = `/v1/organizations/${organizationId}/billing/plan`;
  return { app, modules, organizationId, planPath };
}

describe("billing HTTP contract", () => {
  it("requires authentication and keeps native billing off until a provider is configured", async () => {
    const { app } = await setup();
    const path = "/v1/players/me/plan/store";
    expect((await app.request(path, { method: "POST" })).status).toBe(401);
    const result = await app.request(path, { method: "POST", headers: serviceHeaders(OUTSIDER) });
    expect(result.status).toBe(503);
    await expectMatchesOpenApi(result, "post", "/players/me/plan/store");
  });

  it("binds a store reservation to the authenticated account and never sells a paused plan", async () => {
    let paused = false;
    const { app } = buildAppWithModules(stubFetch, [], {
      mobileStore: {
        status: async () => ({
          sandbox: true,
          active: false,
          renewalPending: paused,
          renewalStore: "play_store" as const,
        }),
      },
    });
    const path = "/players/me/plan/store";
    const request = (body: unknown) =>
      app.request("/v1" + path, {
        method: "PUT",
        headers: serviceHeaders(OUTSIDER),
        body: JSON.stringify(body),
      });
    expect(
      (
        await app.request("/v1" + path, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "reserve" }),
        })
      ).status,
    ).toBe(401);
    expect((await request({ action: "reserve", actorId: ORGANIZER })).status).toBe(400);
    const attempt = { action: "reserve", attemptId: crypto.randomUUID() };
    expect((await request({ ...attempt, attemptId: "broken" })).status).toBe(400);
    const response = await request(attempt);
    expect(response.status).toBe(200);
    await expectMatchesOpenApi(response.clone(), "put", path);
    const { reservationId } = await response.json();
    expect(await (await request(attempt)).json()).toEqual({ reservationId });
    expect((await request({ ...attempt, attemptId: crypto.randomUUID() })).status).toBe(409);
    expect((await request({ action: "release", reservationId })).status).toBe(200);
    paused = true;
    const conflict = await request({ action: "reserve" });
    expect(conflict.status).toBe(409);
    await expectMatchesOpenApi(conflict, "put", path);
    const headers = serviceHeaders(OUTSIDER);
    const plan = await app.request("/v1/players/me/plan", { headers });
    expect(await plan.json()).toMatchObject({
      active: false,
      personal: false,
      pausedStore: "play_store",
    });
    const store = await app.request("/v1" + path, { method: "POST", headers });
    expect(await store.json()).toMatchObject({
      active: false,
      canPurchase: false,
      pausedStore: "play_store",
    });
  });

  it("rejects an obsolete Free response if another device restored access during the lookup", async () => {
    const lookup = deferred();
    const finish = deferred();
    let restoring = false;
    const { app } = buildAppWithModules(stubFetch, [], {
      mobileStore: {
        async status() {
          if (restoring) {
            lookup.resolve();
            await finish.promise;
          }
          return { sandbox: true, active: false, renewalPending: false };
        },
      },
    });
    const request = (body: unknown) =>
      app.request("/v1/players/me/plan/store", {
        method: "PUT",
        headers: serviceHeaders(OUTSIDER),
        body: JSON.stringify(body),
      });
    const { reservationId } = await (await request({ action: "reserve" })).json();
    restoring = true;
    const pending = request({ action: "reserve" });
    await lookup.promise;
    try {
      expect((await request({ action: "release", reservationId })).status).toBe(200);
    } finally {
      finish.resolve();
    }
    expect((await pending).status).toBe(409);
    expect((await request({ action: "reserve" })).status).toBe(200);
  });

  it("returns bootstrap while RevenueCat is unavailable after opening the store", async () => {
    const pending = deferred();
    const lookup = deferred();
    let offline = false;
    const free = { sandbox: true, active: false, renewalPending: false };
    const { app } = buildAppWithModules(stubFetch, [], {
      mobileStore: {
        async status() {
          if (offline) {
            lookup.resolve();
            await pending.promise;
          }
          return free;
        },
      },
    });
    const headers = serviceHeaders(OUTSIDER);
    const opened = await app.request("/v1/players/me/plan/store", { method: "POST", headers });
    expect(opened.status).toBe(200);
    offline = true;
    const bootstrap = app.request("/v1/me/bootstrap", { headers });
    try {
      const first = await Promise.race([bootstrap, lookup.promise]);
      expect(first?.status).toBe(200);
      expect(await first?.json()).toMatchObject({ deletion: { deletion: { status: "active" } } });
    } finally {
      pending.resolve();
      await bootstrap;
    }
  });

  it("only grants a store subscription verified for this account and rechecks it on read", async () => {
    const active = new Set<string>();
    const { app, modules } = buildAppWithModules(stubFetch, [], {
      mobileStore: {
        status: async (id) => ({
          sandbox: true,
          active: active.has(id),
          renewalPending: active.has(id),
        }),
      },
    });
    const path = "/v1/players/me/plan";
    const open = async (actor: string) =>
      app.request(path + "/store", { method: "POST", headers: serviceHeaders(actor) });
    const read = async (actor: string) =>
      (await app.request(path, { headers: serviceHeaders(actor) })).json();
    const response = await open(OUTSIDER);
    await expectMatchesOpenApi(response.clone(), "post", "/players/me/plan/store");
    const store = await parseResponse(playerStoreSchema, response);
    expect(store).toMatchObject({ active: false, canPurchase: true });
    active.add(store.appUserId);
    expect(await read(OUTSIDER)).toMatchObject({ active: true, personal: true });
    expect(await read(ORGANIZER)).toMatchObject({ active: false });
    expect(await (await open(OUTSIDER)).json()).toMatchObject({ active: true, canPurchase: false });
    active.clear();
    expect(await read(OUTSIDER)).toMatchObject({ active: false });
    await modules.accountDeletion.accounts.schedule({
      actorId: asActorId(OUTSIDER),
      requestedAt: new Date("2026-11-01T00:00:00Z"),
      scheduledFor: new Date("2026-12-01T00:00:00Z"),
    });
    expect(await (await open(OUTSIDER)).json()).toMatchObject({ canPurchase: false });
    await modules.accountDeletion.cancel.execute({ actorId: asActorId(OUTSIDER) });
    expect(await (await open(OUTSIDER)).json()).toMatchObject({ canPurchase: true });
  });

  it("activates an App Review sandbox purchase only for the account authorized on the server", async () => {
    const REVIEWER = "actor-app-review";
    const customers = new Set<string>();
    let purchase: object = { is_sandbox: true };
    const mobileStore = revenueCatFromEnv(
      {
        REVENUECAT_ENVIRONMENT: "production",
        REVENUECAT_API_KEY: "sk_fixture",
        REVENUECAT_APP_REVIEW_ACTOR_ID: REVIEWER,
      },
      createFetch((url) => {
        const bought = customers.has(url.split("/").at(-1) ?? "");
        const expires_date = "2027-01-01T00:00:00Z";
        return Response.json({
          subscriber: {
            entitlements: bought
              ? { futrob_player_plus: { product_identifier: "monthly", expires_date } }
              : {},
            subscriptions: bought
              ? { monthly: { store: "app_store", expires_date, ...purchase } }
              : {},
          },
        });
      }),
    );
    const { app } = buildAppWithModules(stubFetch, [], {
      mobileStore,
      clock: { now: () => new Date("2026-12-01T00:00:00Z") },
    });
    const path = "/v1/players/me/plan";
    const open = async (actor: string) =>
      parseResponse(
        playerStoreSchema,
        await app.request(path + "/store", { method: "POST", headers: serviceHeaders(actor) }),
      );
    const read = async (actor: string) =>
      (await app.request(path, { headers: serviceHeaders(actor) })).json();

    const review = await open(REVIEWER);
    const player = await open(OUTSIDER);
    expect(review).toMatchObject({ sandbox: true, active: false, canPurchase: true });
    expect(player).toMatchObject({ sandbox: false, active: false, canPurchase: true });
    customers.add(review.appUserId).add(player.appUserId);

    expect(await read(REVIEWER)).toMatchObject({ active: true, personal: true });
    expect(await open(REVIEWER)).toMatchObject({ active: true, canPurchase: false });
    expect(await read(OUTSIDER)).toMatchObject({ active: false, personal: false });
    expect(await open(OUTSIDER)).toMatchObject({ sandbox: false, active: false });

    // Authorizing a paying customer by mistake must not hide their plan or sell it again.
    purchase = { is_sandbox: false, unsubscribe_detected_at: "2026-11-20T00:00:00Z" };
    expect(await read(REVIEWER)).toMatchObject({ active: true, personal: true });
    expect(await open(REVIEWER)).toMatchObject({
      sandbox: false,
      active: true,
      canPurchase: false,
    });
    const reserve = await app.request(path + "/store", {
      method: "PUT",
      headers: serviceHeaders(REVIEWER),
      body: JSON.stringify({ action: "reserve" }),
    });
    expect(reserve.status).toBe(409);
  });

  it("publishes the catalog anonymously", async () => {
    const { app } = await setup();

    const response = await app.request("/v1/public/plans");

    expect(response.status).toBe(200);
    const body = listPublicPlansResponseSchema.parse(await response.clone().json());
    expect(body.plans.map((plan) => plan.key)).toEqual(["free", "pro", "league"]);
    await expectMatchesOpenApi(response, "get", "/public/plans");
  });

  it("reads the free plan, refuses organizer and outsider writes and audits a superuser assignment", async () => {
    const { app, organizationId, planPath } = await setup();

    const free = await app.request(planPath, { headers: serviceHeaders(ORGANIZER) });
    expect(free.status).toBe(200);
    expect(await free.clone().json()).toMatchObject({
      plan: { key: "free" },
      source: "fallback",
      subscription: null,
      quotas: [{ quota: "provider_sync_jobs", used: 0, limit: 60 }],
      usage: { activeCompetitions: 0, staffMembers: 1 },
    });
    await expectMatchesOpenApi(free, "get", "/organizations/{organizationId}/billing/plan");
    expect((await app.request(planPath, { headers: serviceHeaders(OUTSIDER) })).status).toBe(403);

    const assign = (actorId: string, body: unknown) =>
      app.request(planPath, {
        method: "PUT",
        headers: serviceHeaders(actorId),
        body: JSON.stringify(body),
      });
    const pro = { planKey: "pro", state: { status: "active" }, reason: "Acuerdo comercial" };
    const byOrganizer = await assign(ORGANIZER, pro);
    expect(byOrganizer.status).toBe(403);
    expect(await byOrganizer.clone().json()).toMatchObject({ code: "billing.forbidden" });
    await expectMatchesOpenApi(byOrganizer, "put", "/organizations/{organizationId}/billing/plan");
    expect((await assign(SUPERUSER, { ...pro, planKey: "gold" })).status).toBe(400);

    const assigned = await assign(SUPERUSER, pro);
    expect(assigned.status).toBe(200);
    await expectMatchesOpenApi(assigned, "put", "/organizations/{organizationId}/billing/plan");

    const after = await (
      await app.request(planPath, { headers: serviceHeaders(ORGANIZER) })
    ).json();
    expect(after).toMatchObject({
      organizationId,
      plan: { key: "pro" },
      source: "subscription",
      subscription: { planKey: "pro", state: { status: "active" } },
      recentChanges: [
        {
          changedByActorId: SUPERUSER,
          before: null,
          after: { planKey: "pro" },
          reason: "Acuerdo comercial",
        },
      ],
    });
    const entitlements = await app.request(
      `/v1/organizations/${organizationId}/billing/entitlements`,
      { headers: serviceHeaders(ORGANIZER) },
    );
    expect(await entitlements.clone().json()).toMatchObject({
      planKey: "pro",
      entitlements: { features: { performanceRanking: true } },
    });
    await expectMatchesOpenApi(
      entitlements,
      "get",
      "/organizations/{organizationId}/billing/entitlements",
    );
  });

  it("lets the organizer request a paid plan and withdraw it, and the superuser fulfil it by assigning", async () => {
    const { app, organizationId, planPath } = await setup();
    const requestPath = `/v1/organizations/${organizationId}/billing/plan-request`;
    const queuePath = "/v1/billing/plan-requests";
    const send = (path: string, method: string, actorId: string, body?: unknown) =>
      app.request(path, {
        method,
        headers: serviceHeaders(actorId),
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    const planOf = async () => (await send(planPath, "GET", ORGANIZER)).json();

    expect((await send(requestPath, "PUT", OUTSIDER, { planKey: "pro" })).status).toBe(403);
    expect((await send(requestPath, "PUT", ORGANIZER, { planKey: "free" })).status).toBe(400);
    const requested = await send(requestPath, "PUT", ORGANIZER, { planKey: "pro" });
    expect(requested.status).toBe(200);
    expect(await requested.clone().json()).toMatchObject({
      organizationId,
      request: { planKey: "pro" },
    });
    await expectMatchesOpenApi(
      requested,
      "put",
      "/organizations/{organizationId}/billing/plan-request",
    );
    expect(await planOf()).toMatchObject({
      plan: { key: "free" },
      pendingRequest: { planKey: "pro" },
    });

    expect((await send(queuePath, "GET", ORGANIZER)).status).toBe(403);
    const queue = await send(queuePath, "GET", SUPERUSER);
    expect(queue.status).toBe(200);
    expect(await queue.clone().json()).toMatchObject({
      requests: [{ organizationId, organizationName: "Liga Billing", planKey: "pro" }],
    });
    await expectMatchesOpenApi(queue, "get", "/billing/plan-requests");

    const withdrawn = await send(requestPath, "DELETE", ORGANIZER);
    expect(withdrawn.status).toBe(204);
    await expectMatchesOpenApi(
      withdrawn,
      "delete",
      "/organizations/{organizationId}/billing/plan-request",
    );
    expect(await planOf()).toMatchObject({ pendingRequest: null });
    expect((await send(requestPath, "DELETE", OUTSIDER)).status).toBe(403);

    await send(requestPath, "PUT", ORGANIZER, { planKey: "pro" });
    const assigned = await send(planPath, "PUT", SUPERUSER, {
      planKey: "pro",
      state: { status: "active" },
      reason: "Pago confirmado",
    });
    expect(assigned.status).toBe(200);
    expect(await planOf()).toMatchObject({
      plan: { key: "pro" },
      pendingRequest: null,
      recentChanges: [{ changedByActorId: SUPERUSER, reason: "Pago confirmado" }],
    });
    expect(await (await send(queuePath, "GET", SUPERUSER)).json()).toEqual({ requests: [] });
    expect((await send(requestPath, "PUT", ORGANIZER, { planKey: "pro" })).status).toBe(400);
  });

  it("answers 402 for a second active competition and for a sync past the monthly quota", async () => {
    const { app, organizationId } = await setup();
    const createCompetition = (name: string) =>
      app.request(`/v1/organizations/${organizationId}/competitions`, {
        method: "POST",
        headers: serviceHeaders(ORGANIZER),
        body: JSON.stringify({ ...onboardingCompetition, name }),
      });
    expect((await createCompetition("Liga 1")).status).toBe(201);

    const second = await createCompetition("Liga 2");
    expect(second.status).toBe(402);
    expect(await second.clone().json()).toMatchObject({
      code: "competitions.plan_limit_reached",
      details: { planLimit: "active_competitions", max: 1 },
    });
    await expectMatchesOpenApi(second, "post", "/organizations/{organizationId}/competitions");

    const enqueue = (externalClubId: string) =>
      app.request("/v1/internal/game-data/sync-jobs", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${INTERNAL_JOB_SECRET}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          organizationId,
          providerKey: "ea-clubs",
          externalClubId,
          platform: "common-gen5",
          gameEdition: "fc26",
          matchType: "friendlyMatch",
          maxResultCount: 10,
        }),
      });
    for (let index = 0; index < 60; index++) {
      expect((await enqueue(`club-${index}`)).status).toBe(202);
    }
    const exhausted = await enqueue("club-60");
    expect(exhausted.status).toBe(402);
    expect(await exhausted.clone().json()).toMatchObject({
      code: "game_data.sync_quota_exhausted",
      details: { planLimit: "provider_sync_jobs", max: 60, used: 60 },
    });
    await expectMatchesOpenApi(exhausted, "post", "/internal/game-data/sync-jobs");
    expect((await enqueue("club-0")).status).toBe(202);
  });
});

describe("Player Plus", () => {
  it("rejects trial commands and only exposes personal payment status", async () => {
    const { app } = await setup();
    const path = "/v1/players/me/plan";
    const send = (body: unknown) =>
      app.request(path, {
        method: "POST",
        headers: serviceHeaders(OUTSIDER),
        body: JSON.stringify(body),
      });
    for (const action of ["startTrial", "endTrial"])
      expect((await send({ action })).status).toBe(400);
    expect((await send({ action: "status", country: "PE", actorId: ORGANIZER })).status).toBe(400);
    expect(
      (
        await send({
          action: "checkout",
          plan: "pro",
          country: "PE",
          accepted: true,
          locale: "es",
          version: CHECKOUT_VERSION,
        })
      ).status,
    ).toBe(400);
    const response = await send({ action: "status", country: "PE" });
    await expectMatchesOpenApi(response.clone(), "post", "/players/me/plan");
    expect(await response.json()).toEqual({
      enabled: false,
      order: null,
      receipts: [],
      provider: null,
      publicKey: null,
    });
    expect(
      await (await app.request(path, { headers: serviceHeaders(OUTSIDER) })).json(),
    ).toMatchObject({ personal: false, active: false });
  });
  it("requires the creator, current organizer role, effective plan and personal consent", async () => {
    const { app, modules, organizationId, planPath } = await setup();
    const api = "/v1/players/me/plan";
    const set = (actor: string, enabled: boolean) =>
      app.request(api, {
        method: "PUT",
        headers: serviceHeaders(actor),
        body: JSON.stringify({ enabled }),
      });
    const read = async () =>
      (await app.request(api, { headers: serviceHeaders(ORGANIZER) })).json();
    const plan = async (planKey: string) =>
      expect(
        (
          await app.request(planPath, {
            method: "PUT",
            headers: serviceHeaders(SUPERUSER),
            body: JSON.stringify({ planKey, state: { status: "active" }, reason: "test" }),
          })
        ).status,
      ).toBe(200);
    expect((await set(ORGANIZER, true)).status).toBe(403);
    await plan("pro");
    expect(await read()).toMatchObject({ active: false, eligible: true, optedIn: false });
    const members = modules.organizations.repositories.memberships;
    const id = asOrganizationId(organizationId);
    await members.add({
      organizationId: id,
      actorId: asActorId(OUTSIDER),
      role: "organizer",
      createdAt: new Date(),
    });
    expect((await set(OUTSIDER, true)).status).toBe(403);
    const activation = await set(ORGANIZER, true);
    await expectMatchesOpenApi(activation.clone(), "put", "/players/me/plan");
    expect(await activation.json()).toMatchObject({ active: true, personal: false });
    await plan("league");
    expect(await read()).toMatchObject({ active: true });
    await members.updateRole({
      organizationId: id,
      actorId: asActorId(ORGANIZER),
      role: "staff",
      createdAt: new Date(),
    });
    expect(await read()).toMatchObject({ active: false, eligible: false });
    await members.updateRole({
      organizationId: id,
      actorId: asActorId(ORGANIZER),
      role: "organizer",
      createdAt: new Date(),
    });
    expect(await read()).toMatchObject({ active: true });
    await plan("free");
    expect(await read()).toMatchObject({ active: false });
    expect((await set(ORGANIZER, false)).status).toBe(200);
    await plan("pro");
    expect(await read()).toMatchObject({ active: false });
  });

  it("rejects administrator trial grants, denies unauthorized inspection and reports cancellation history", async () => {
    let now = new Date("2026-10-22T12:00:00Z");
    const { app } = await setup({ now: () => now });
    const path = "/v1/billing/player-plus";
    const inspect = (actor = SUPERUSER) =>
      app.request(path + "?actorId=" + OUTSIDER, { headers: serviceHeaders(actor) });
    const change = (state: { status: string; trialEndsAt?: string }) =>
      app.request(path, {
        method: "PUT",
        headers: serviceHeaders(SUPERUSER),
        body: JSON.stringify({ actorId: OUTSIDER, state, reason: "beta" }),
      });
    expect((await inspect(ORGANIZER)).status).toBe(403);
    expect((await inspect(OUTSIDER)).status).toBe(403);
    expect(await (await inspect()).json()).toMatchObject({ state: null, recentChanges: [] });
    expect((await change({ status: "trialing", trialEndsAt: "2099-01-01T00:00:00Z" })).status).toBe(
      400,
    );
    expect((await change({ status: "trialing" })).status).toBe(400);
    const active = { status: "active" };
    expect((await change(active)).status).toBe(200);
    expect((await change(active)).status).toBe(200);
    expect(await (await inspect()).json()).toMatchObject({ state: active, personal: true });
    now = new Date("2026-10-23T12:00:00Z");
    expect((await change({ status: "canceled" })).status).toBe(200);
    const response = await inspect();
    await expectMatchesOpenApi(response.clone(), "get", "/billing/player-plus");
    expect(await response.json()).toMatchObject({
      state: { status: "canceled" },
      personal: false,
      recentChanges: [
        {
          before: { state: active },
          after: { state: { status: "canceled" } },
          changedByActorId: SUPERUSER,
          reason: "beta",
        },
        { before: null, after: { state: active } },
      ],
    });
  });

  it("keeps manual personal subscriptions separate from organization access", async () => {
    const { app } = await setup();
    const assign = (actor: string, status: string) =>
      app.request("/v1/billing/player-plus", {
        headers: serviceHeaders(actor),
        method: "PUT",
        body: JSON.stringify({ actorId: OUTSIDER, state: { status }, reason: "beta" }),
      });
    const read = async () =>
      (await app.request("/v1/players/me/plan", { headers: serviceHeaders(OUTSIDER) })).json();
    expect((await assign(ORGANIZER, "active")).status).toBe(403);
    expect((await assign(SUPERUSER, "active")).status).toBe(200);
    expect(await read()).toMatchObject({ active: true, personal: true, eligible: false });
    expect((await assign(SUPERUSER, "canceled")).status).toBe(200);
    expect(await read()).toMatchObject({ active: false, personal: false });
  });
});
