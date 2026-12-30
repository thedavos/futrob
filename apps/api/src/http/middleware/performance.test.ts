import { performanceDiagnosticsResponseSchema } from "@futrob/api-contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import { createApp } from "@/app.ts";
import type { CorrelationLogEntry } from "@/context/request-correlation.ts";
import { createModules } from "@/di/create-modules.ts";
import { expectMatchesOpenApi } from "@/http/contract/openapi-contract.ts";
import { INTERNAL_JOB_SECRET, onboardingCompetition, stubFetch } from "@/http/http-app.harness.ts";
import { createOrganizationCompetitionFixture } from "@/http/organization-competition.fixture.ts";
import { parseResponse } from "@/http/parse-response.ts";

const BFF_SECRET = "test-bff-secret";
const DIAGNOSTICS = "/v1/internal/diagnostics/performance";

function buildMeasuredApp(options: { readonly serverTimingEnabled?: boolean } = {}) {
  const entries: CorrelationLogEntry[] = [];
  const modules = createModules({
    fetcher: stubFetch,
    eaClubsBaseUrl: "https://proclubs.ea.com/api/fc",
    pool: undefined,
    resultsSystemActorId: "system:results",
    schedulingSystemActorId: "system:scheduling",
  });
  const app = createApp({
    modules,
    checkDbHealth: () => Promise.resolve("skipped"),
    internalJobSecret: INTERNAL_JOB_SECRET,
    bffServiceSecret: BFF_SECRET,
    correlationLogger: { info: (entry) => entries.push(entry), error: () => undefined },
    ...options,
  });
  const diagnostics = (secret: string | null) =>
    app.request(DIAGNOSTICS, {
      headers: secret === null ? {} : { Authorization: `Bearer ${secret}` },
    });
  const runJob = async (path: string, secret = INTERNAL_JOB_SECRET) =>
    app.request(path, { method: "POST", headers: { Authorization: `Bearer ${secret}` } });
  return { app, modules, entries, diagnostics, runJob };
}

describe("performance diagnostics", () => {
  it("groups requests by route template, never by requested path", async () => {
    const { app, entries, diagnostics } = buildMeasuredApp();
    await app.request("/v1/public/organizations/club-uno/competitions/copa-1");
    await app.request("/v1/public/organizations/club-dos/competitions/copa-2");
    await app.request("/v1/organizations/mine");
    await app.request("/v1/nope/ana@club.mx");

    const response = await diagnostics(INTERNAL_JOB_SECRET);

    expect(response.headers.get("cache-control")).toBe("no-store");
    await expectMatchesOpenApi(response.clone(), "get", "/internal/diagnostics/performance");
    const body = await parseResponse(performanceDiagnosticsResponseSchema, response);
    expect(body.pools).toEqual([]);
    expect(Object.fromEntries(body.routes.map((route) => [route.route, route.requests]))).toEqual({
      "/v1/public/organizations/:organizationSlug/competitions/:competitionKey": 2,
      "/v1/organizations/mine": 1,
      unmatched: 1,
    });
    expect(JSON.stringify(body)).not.toMatch(/club-uno|copa-1|ana@club/);
    expect(entries[0]).toMatchObject({
      event: "http.request.completed",
      route: "/v1/public/organizations/:organizationSlug/competitions/:competitionKey",
      queries: 0,
      poolWaitMs: 0,
    });
  });

  it.each([
    ["an anonymous caller", null],
    ["the web BFF", BFF_SECRET],
    ["a user session token", "session-token"],
  ])("refuses %s", async (_name, secret) => {
    const response = await buildMeasuredApp().diagnostics(secret);
    expect(response.status).toBe(401);
    expect(await response.text()).not.toContain("routes");
  });

  it("sends Server-Timing only when the environment asks for it", async () => {
    const path = "/v1/public/plans";
    const off = await buildMeasuredApp().app.request(path);
    const on = await buildMeasuredApp({ serverTimingEnabled: true }).app.request(path);

    expect(off.headers.has("server-timing")).toBe(false);
    expect(on.headers.get("server-timing")).toMatch(
      /^total;dur=[\d.]+, db;dur=[\d.]+;desc="0 queries", pool;dur=[\d.]+$/,
    );
  });

  it("suppresses Server-Timing on concealed competition reads while keeping internal measurements (#561)", async () => {
    const { app, entries, diagnostics } = buildMeasuredApp({ serverTimingEnabled: true });
    const bffHeaders = (actorId: string) => ({
      Authorization: `Bearer ${BFF_SECRET}`,
      "X-Futrob-Actor-Id": actorId,
      "Content-Type": "application/json",
    });
    const owner = "actor-timing-owner";
    const outsider = "actor-timing-outsider";
    const created = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: bffHeaders(owner),
      body: JSON.stringify({
        name: "Timing Org",
        competition: onboardingCompetition,
        gameAccount: null,
      }),
    });
    const draftId = created.competition.competition.id;
    const missingId = "00000000-0000-4000-8000-000000000999";

    const hiddenResponses = await Promise.all([
      app.request(`/v1/organizations/${created.organizationId}/competitions/${draftId}`, {
        headers: bffHeaders(outsider),
      }),
      app.request(`/v1/organizations/${created.organizationId}/competitions/${missingId}`, {
        headers: bffHeaders(outsider),
      }),
      app.request(
        `/v1/organizations/${created.organizationId}/competitions/${draftId}/participants`,
        { headers: bffHeaders(outsider) },
      ),
      app.request(
        `/v1/organizations/${created.organizationId}/competitions/${missingId}/participants`,
        { headers: bffHeaders(outsider) },
      ),
    ]);
    for (const res of hiddenResponses) {
      expect(res.status).toBe(404);
      expect(res.headers.has("server-timing")).toBe(false);
    }

    const allowed = await app.request(
      `/v1/organizations/${created.organizationId}/competitions/${draftId}`,
      { headers: bffHeaders(owner) },
    );
    expect(allowed.status).toBe(200);
    expect(allowed.headers.has("server-timing")).toBe(true);

    const body = await parseResponse(
      performanceDiagnosticsResponseSchema,
      await diagnostics(INTERNAL_JOB_SECRET),
    );
    expect(
      body.routes.find(
        (route) => route.route === "/v1/organizations/:organizationId/competitions/:competitionId",
      )?.requests,
    ).toBe(3);
    expect(
      entries.filter(
        (entry) =>
          entry.event === "http.request.completed" &&
          entry.route === "/v1/organizations/:organizationId/competitions/:competitionId",
      ),
    ).toHaveLength(3);
  });
});

describe("request log of cron calls", () => {
  const REMINDERS = "/v1/internal/notifications/upcoming-matches/run";
  const QUIET_CRON_CALLS = [
    "/v1/internal/notifications/email-dispatch/run",
    REMINDERS,
    "/v1/internal/results/candidate-recalculation/run",
    "/v1/internal/results/confirmation-expiry/run",
    "/v1/internal/game-data/sync-jobs/enqueue-due",
    "/v1/internal/scheduling/reschedule-expiry/run",
    "/v1/internal/teams/external-club-crests/run",
  ];

  it("skips the quick successful ones but still measures them", async () => {
    const { entries, diagnostics, runJob } = buildMeasuredApp();
    for (const path of QUIET_CRON_CALLS) {
      const response = await runJob(path);
      expect(response.status, path).toBe(200);
      expect(response.headers.get("x-request-id"), path).toBeTruthy();
    }

    expect(entries).toEqual([]);
    const body = await parseResponse(
      performanceDiagnosticsResponseSchema,
      await diagnostics(INTERNAL_JOB_SECRET),
    );
    expect(new Set(body.routes.map(({ route }) => route))).toEqual(new Set(QUIET_CRON_CALLS));
  });

  it("keeps the evidence of run-next and account deletion", async () => {
    const { entries, runJob } = buildMeasuredApp();
    const paths = [
      "/v1/internal/game-data/sync-jobs/run-next",
      "/v1/internal/identity/account-deletion/run",
    ];
    for (const path of paths) expect((await runJob(path)).status, path).toBeLessThan(400);

    expect(entries.map(({ event, path }) => [event, path])).toEqual(
      paths.map((path) => ["http.request.completed", path]),
    );
  });

  it("logs refused and failed ones", async () => {
    const { entries, modules, runJob } = buildMeasuredApp();
    vi.spyOn(modules.runUpcomingMatchReminders, "execute").mockRejectedValueOnce(new Error("down"));

    await runJob(REMINDERS, BFF_SECRET);
    await runJob(REMINDERS);

    expect(entries).toMatchObject([
      { event: "http.request.completed", path: REMINDERS, status: 401 },
      { event: "http.request.completed", path: REMINDERS, status: 500 },
    ]);
  });

  it("logs slow ones", async () => {
    const { entries, modules, runJob } = buildMeasuredApp();
    const execute = modules.runUpcomingMatchReminders.execute.bind(
      modules.runUpcomingMatchReminders,
    );
    let elapsedMs = 0;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => elapsedMs);
    vi.spyOn(modules.runUpcomingMatchReminders, "execute").mockImplementationOnce(() => {
      elapsedMs = 1_000;
      return execute();
    });

    const response = await runJob(REMINDERS).finally(() => clock.mockRestore());

    expect(response.status).toBe(200);
    expect(entries).toMatchObject([{ path: REMINDERS, status: 200, durationMs: 1_000 }]);
  });
});
