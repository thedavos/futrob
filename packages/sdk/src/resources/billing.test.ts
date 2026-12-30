import { describe, expect, it } from "vite-plus/test";
import { createFutrobClient } from "../client.ts";
import { FutrobApiError } from "../errors.ts";
import { mockFetch, requestUrl } from "../testing/mock-fetch.ts";
import { isPlanGatedErrorCode } from "./billing.ts";

const entitlements = {
  limits: { activeCompetitions: 1, teamsPerCompetition: 12, staffMembers: 2 },
  quotas: { provider_sync_jobs: { amount: 60, period: "calendar_month_utc", fairUse: false } },
  features: {
    competitionFormats: ["league", "knockout"],
    automaticProviderSync: false,
    priorityProviderSync: false,
    performanceRanking: false,
    premiumAnalytics: false,
    organizerAnalytics: "none",
    portalBranding: "futrob",
    notificationChannels: ["web"],
  },
};

describe("billing SDK resource", () => {
  it("opens the store for the authenticated actor without accepting an identity or a receipt", async () => {
    const access = { appUserId: "opaque-id", sandbox: true, active: false, canPurchase: true };
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        expect(new URL(requestUrl(input)).pathname).toBe("/api/v1/players/me/plan/store");
        expect(init?.method).toBe("POST");
        expect(init?.body).toBeUndefined();
        return Response.json(access);
      }),
    });
    expect(await client.billing.openPlayerStore()).toEqual(access);
  });

  it("forwards the same mobile attempt when recovering a reservation", async () => {
    const attemptId = crypto.randomUUID();
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (_input, init) => {
        expect(JSON.parse(String(init?.body))).toEqual({ action: "reserve", attemptId });
        return Response.json({ reservationId: attemptId });
      }),
    });
    expect(await client.billing.playerStoreCheckout({ action: "reserve", attemptId })).toEqual({
      reservationId: attemptId,
    });
  });

  it("sends the reservation handle only in the authenticated request body", async () => {
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        expect(requestUrl(input)).toBe("https://app.example.com/api/v1/players/me/plan/store");
        expect(init?.method).toBe("PUT");
        expect(JSON.parse(String(init?.body))).toEqual({
          action: "release",
          reservationId: "mine",
        });
        return Response.json({ reservationId: null });
      }),
    });
    expect(
      await client.billing.playerStoreCheckout({ action: "release", reservationId: "mine" }),
    ).toEqual({ reservationId: null });
  });

  it("reads personal billing status for the signed-in account without specifying an actor", async () => {
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        expect(new URL(requestUrl(input)).pathname).toBe("/api/v1/players/me/plan");
        expect(init?.method).toBe("POST");
        expect(JSON.parse(String(init?.body))).toEqual({ action: "status", country: "PE" });
        return Response.json({
          enabled: false,
          provider: null,
          publicKey: null,
          order: null,
          receipts: [],
        });
      }),
    });
    expect(await client.billing.playerPayment({ action: "status", country: "PE" })).toMatchObject({
      enabled: false,
      order: null,
    });
  });
  it("encodes the target account for a manual personal subscription", async () => {
    const actorId = "player+1&team=2";
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        const url = new URL(requestUrl(input));
        expect(url.pathname).toBe("/api/v1/billing/player-plus");
        if (init?.method === "PUT") {
          expect(JSON.parse(String(init.body))).toEqual({
            actorId,
            state: { status: "active" },
            reason: "manual",
          });
          return Response.json({ saved: true });
        }
        expect([...url.searchParams]).toEqual([["actorId", actorId]]);
        return Response.json({ personal: false, state: null, recentChanges: [] });
      }),
    });
    expect((await client.billing.getPlayerPlus(actorId)).state).toBeNull();
    expect(
      (
        await client.billing.assignPlayerPlus({
          actorId,
          state: { status: "active" },
          reason: "manual",
        })
      ).saved,
    ).toBe(true);
  });

  it("reads the public catalog anonymously and assigns a plan with PUT", async () => {
    const requests: { url: string; method: string; authorization: string | null; body: unknown }[] =
      [];
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        const url = requestUrl(input);
        requests.push({
          url,
          method: init?.method ?? "GET",
          authorization: new Headers(init?.headers).get("authorization"),
          body: init?.body ? JSON.parse(String(init.body)) : null,
        });
        if (url.endsWith("/public/plans")) {
          return Response.json({ plans: [{ key: "free", version: 1, entitlements }] });
        }
        return Response.json({
          organizationId: "org 1",
          subscription: {
            planKey: "pro",
            state: { status: "active" },
            updatedAt: "2026-10-29T12:00:00.000Z",
          },
        });
      }),
    });

    const catalog = await client.billing.listPublicPlans();
    const assigned = await client.billing.assignOrganizationPlan("org 1", {
      planKey: "pro",
      state: { status: "active" },
      reason: "Acuerdo",
    });

    expect(catalog.plans[0]?.entitlements.limits.activeCompetitions).toBe(1);
    expect(assigned.subscription.planKey).toBe("pro");
    expect(requests).toEqual([
      {
        url: "https://app.example.com/api/v1/public/plans",
        method: "GET",
        authorization: null,
        body: null,
      },
      {
        url: "https://app.example.com/api/v1/organizations/org%201/billing/plan",
        method: "PUT",
        authorization: null,
        body: { planKey: "pro", state: { status: "active" }, reason: "Acuerdo" },
      },
    ]);
  });

  it("requests a plan with PUT, withdraws it with DELETE and lists the queue", async () => {
    const requests: { url: string; method: string; body: unknown }[] = [];
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        const url = requestUrl(input);
        requests.push({
          url,
          method: init?.method ?? "GET",
          body: init?.body ? JSON.parse(String(init.body)) : null,
        });
        if (init?.method === "DELETE") return new Response(null, { status: 204 });
        if (url.endsWith("/billing/plan-requests")) {
          return Response.json({
            requests: [
              {
                organizationId: "org 1",
                organizationName: "Liga",
                planKey: "pro",
                requestedAt: "2026-10-29T12:00:00.000Z",
              },
            ],
          });
        }
        return Response.json({
          organizationId: "org 1",
          request: { planKey: "pro", requestedAt: "2026-10-29T12:00:00.000Z" },
        });
      }),
    });

    const requested = await client.billing.requestOrganizationPlan("org 1", { planKey: "pro" });
    await client.billing.cancelOrganizationPlanRequest("org 1");
    const queue = await client.billing.listPlanRequests();

    expect(requested.request.planKey).toBe("pro");
    expect(queue.requests[0]?.organizationName).toBe("Liga");
    expect(requests).toEqual([
      {
        url: "https://app.example.com/api/v1/organizations/org%201/billing/plan-request",
        method: "PUT",
        body: { planKey: "pro" },
      },
      {
        url: "https://app.example.com/api/v1/organizations/org%201/billing/plan-request",
        method: "DELETE",
        body: null,
      },
      { url: "https://app.example.com/api/v1/billing/plan-requests", method: "GET", body: null },
    ]);
  });

  it("surfaces plan gating as a 402 FutrobApiError with a recognizable code", async () => {
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async () =>
        Response.json(
          {
            code: "game_data.sync_quota_exhausted",
            messageKey: "errors.game_data.sync_quota_exhausted",
          },
          { status: 402 },
        ),
      ),
    });

    const error = await client.billing.getOrganizationPlan("org-1").catch((caught) => caught);

    expect(error).toBeInstanceOf(FutrobApiError);
    expect(error).toMatchObject({ status: 402, code: "game_data.sync_quota_exhausted" });
    expect(isPlanGatedErrorCode(error.code)).toBe(true);
    expect(isPlanGatedErrorCode("authorization.forbidden")).toBe(false);
  });
});
