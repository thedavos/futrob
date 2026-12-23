import { describe, expect, it } from "vite-plus/test";
import { createApp } from "@/app.ts";
import { createModules } from "@/di/create-modules.ts";
import { expectMatchesOpenApi } from "@/http/contract/openapi-contract.ts";
import { INTERNAL_JOB_SECRET, serviceHeaders, stubFetch } from "@/http/http-app.harness.ts";
import {
  apiErrorSchema,
  competitionStandingRowSchema,
  getCompetitionRankingsResponseSchema,
  getCompetitionStandingsResponseSchema,
} from "@futrob/api-contracts";
import { COMPETITION_STANDING_FORMULA_VERSION, RANKING_FORMULA_VERSION } from "@futrob/statistics";
import { asActorId } from "@futrob/shared-kernel";
import { z } from "zod";
import { generateFixturePlan } from "@futrob/scheduling";
import {
  PERFORMANCE_HOME_CAPTAIN,
  seedPerformanceModule,
  seedPerformanceResults,
} from "@/testing/team-performance-module.fixture.ts";
import {
  performanceAway,
  performanceHome,
  performanceScope,
} from "../../../../../packages/statistics/src/domain/policies/team-performance.fixture.ts";

/** The standings snapshot as validated by clients released before #359 (mobile included). */
const legacyStandingsSchema = z.object({
  standings: z
    .object({
      competitionId: z.string().min(1),
      organizationId: z.string().min(1),
      formulaVersion: z.enum(["points-gd-gf-v1", "swiss-points-buchholz-gd-gf-v1"]),
      rows: z.array(competitionStandingRowSchema),
      sourceRevisionMax: z.number().int().nonnegative(),
      updatedAt: z.string().datetime(),
      playoffSpots: z.number().int().positive().nullable(),
      swiss: z.unknown().nullable(),
    })
    .nullable(),
});

const PATH = "/organizations/{organizationId}/competitions/{competitionId}/standings";
const URL = "/api/v1/organizations/organization-1/competitions/competition-1/standings";

async function standingsApp() {
  const modules = createModules({
    pool: undefined,
    fetcher: stubFetch,
    eaClubsBaseUrl: "https://provider.invalid",
  });
  await seedPerformanceModule(modules);
  const app = createApp({
    modules,
    correlationLogger: { info() {}, error() {} },
    internalJobSecret: INTERNAL_JOB_SECRET,
    checkDbHealth: async () => "skipped",
  });
  return { app, modules };
}

describe("competition standings OpenAPI contract", () => {
  it("matches an empty 200 snapshot and a 403 without statistics.read", async () => {
    const { app } = await standingsApp();
    const empty = await app.request(URL, { headers: serviceHeaders("actor-1") });
    expect(empty.status).toBe(200);
    expect(await empty.clone().json()).toEqual({ standings: null });
    await expectMatchesOpenApi(empty, "get", PATH);

    const forbidden = await app.request(URL, { headers: serviceHeaders("outsider") });
    expect(forbidden.status).toBe(403);
    await expectMatchesOpenApi(forbidden, "get", PATH);
  });

  it("answers 304 to a current validator only after statistics.read is granted (#407)", async () => {
    const { app, modules } = await standingsApp();
    await seedPerformanceResults(modules);
    const full = await app.request(URL, { headers: serviceHeaders("actor-1") });
    expect(full.status).toBe(200);
    const etag = full.headers.get("etag");
    expect(etag).toMatch(/^W\/"[\w-]{22}"$/);
    expect(full.headers.get("cache-control")).toBe("private, no-cache");
    expect(full.headers.get("vary")?.toLowerCase()).toContain("x-futrob-actor-id");

    const revalidated = await app.request(URL, {
      headers: { ...serviceHeaders("actor-1"), "If-None-Match": etag ?? "" },
    });
    expect(revalidated.status).toBe(304);
    expect(await revalidated.text()).toBe("");
    expect(revalidated.headers.get("etag")).toBe(etag);
    expect(revalidated.headers.get("cache-control")).toBe("private, no-cache");
    expect(revalidated.headers.get("content-length")).toBeNull();

    // A validator copied from someone who may read the table proves nothing to an outsider.
    const outsider = await app.request(URL, {
      headers: { ...serviceHeaders("outsider"), "If-None-Match": etag ?? "" },
    });
    expect(outsider.status).toBe(403);
    expect(outsider.headers.get("etag")).toBeNull();
    expect(outsider.headers.get("cache-control")).toBe("no-store");

    const stale = await app.request(URL, {
      headers: { ...serviceHeaders("actor-1"), "If-None-Match": 'W/"stale"' },
    });
    expect(stale.status).toBe(200);
    expect(stale.headers.get("etag")).toBe(etag);
  });

  it("returns each team's form and the playoff cut of a league-playoffs fixture", async () => {
    const { app, modules } = await standingsApp();
    await seedPerformanceResults(modules);

    const withoutFixture = await app.request(URL, { headers: serviceHeaders("actor-1") });
    expect(withoutFixture.status).toBe(200);
    await expectMatchesOpenApi(withoutFixture.clone(), "get", PATH);
    const stored = await modules.statistics.ports.standings.findByCompetition(
      performanceScope.competitionId,
      performanceScope.organizationId,
    );
    expect(stored?.formulaVersion).toBe(COMPETITION_STANDING_FORMULA_VERSION);
    const json = await withoutFixture.json();
    // Stored as v2 (one table per stage), still readable by a client that predates `tables`.
    expect(legacyStandingsSchema.safeParse(json).success).toBe(true);
    const before = getCompetitionStandingsResponseSchema.parse(json);
    expect(before.standings?.formulaVersion).toBe("points-gd-gf-v1");
    expect(before.standings?.tables.map((table) => table.rows.length)).toEqual([2]);
    expect(before.standings?.playoffSpots).toBeNull();
    expect(before.standings?.rows.map((row) => row.form.length)).toEqual([3, 3]);

    await modules.scheduling.fixturePlans.save(
      generateFixturePlan({
        ...performanceScope,
        generationVersion: 1,
        rulesVersion: 1,
        format: "league-playoffs",
        timeZone: "America/Lima",
        startsAt: new Date("2026-09-01T01:00:00.000Z"),
        roundIntervalDays: 7,
        officialMatchCounts: { regular: 1, knockout: 1 },
        resolutionModes: { regular: "independent_matches", knockout: "independent_matches" },
        seed: [performanceHome, performanceAway],
        homeAndAway: false,
        playoffs: { teamCount: 2 },
      }),
    );
    const withFixture = await app.request(URL, { headers: serviceHeaders("actor-1") });
    await expectMatchesOpenApi(withFixture.clone(), "get", PATH);
    expect(
      getCompetitionStandingsResponseSchema.parse(await withFixture.json()).standings?.playoffSpots,
    ).toBe(2);
  });

  it("enriches standings with teamName and rankings with per-team visibility and revision-bound pagination (#406)", async () => {
    const { app, modules } = await standingsApp();
    await seedPerformanceResults(modules);

    // Standings include server-resolved teamName in batch.
    const standingsRes = await app.request(URL, { headers: serviceHeaders("actor-1") });
    expect(standingsRes.status).toBe(200);
    const standingsBody = getCompetitionStandingsResponseSchema.parse(await standingsRes.json());
    expect(standingsBody.standings?.rows.map((row) => [row.teamId, row.teamName])).toEqual([
      ["team-a", "team-a"],
      ["team-b", "team-b"],
    ]);

    // Seed a two-player scorer ranking spanning team-a and team-b so we can verify
    // both per-team visibility (teams.roster.read) and revision-bound cursor pagination.
    const saveSnapshot = (revision: number) =>
      modules.statistics.ports.rankings.replaceForCompetition(
        performanceScope.competitionId,
        performanceScope.organizationId,
        [
          {
            competitionId: performanceScope.competitionId,
            organizationId: performanceScope.organizationId,
            kind: "scorer",
            formulaVersion: RANKING_FORMULA_VERSION,
            rows: [
              {
                position: 1,
                playerProfileId: `profile-${PERFORMANCE_HOME_CAPTAIN}`,
                teamId: performanceHome,
                value: 5,
                matchesPlayed: 3,
                minutes: 270,
              },
              {
                position: 2,
                playerProfileId: "profile-performance-away-captain",
                teamId: performanceAway,
                value: 3,
                matchesPlayed: 3,
                minutes: 270,
              },
            ],
            eligibility: { minimumMatches: 0, minimumTeamMinutesRatio: 0 },
            sourceRevisionMax: revision,
            updatedAt: new Date(`2026-09-0${revision}T00:00:00.000Z`),
          },
        ],
      );
    await saveSnapshot(1);

    const rankingsPath = "/organizations/{organizationId}/competitions/{competitionId}/rankings";
    const rankingsUrl =
      "/api/v1/organizations/organization-1/competitions/competition-1/rankings?kind=scorer";

    // Organizer sees all names and namesRestricted: "none".
    const orgRes = await app.request(rankingsUrl, { headers: serviceHeaders("actor-1") });
    expect(orgRes.status).toBe(200);
    await expectMatchesOpenApi(orgRes.clone(), "get", rankingsPath);
    const orgBody = getCompetitionRankingsResponseSchema.parse(await orgRes.json());
    expect(orgBody.rankings[0]?.namesRestricted).toBe("none");
    expect(orgBody.rankings[0]?.rows.map((row) => [row.teamId, row.teamName])).toEqual([
      ["team-a", "team-a"],
      ["team-b", "team-b"],
    ]);
    expect(orgBody.rankings[0]?.nextCursor).toBeUndefined();

    // Home captain can read competition statistics and team-a roster, NOT team-b -> rival names stay null!
    await modules.organizations.repositories.memberships.add({
      organizationId: performanceScope.organizationId,
      actorId: PERFORMANCE_HOME_CAPTAIN,
      role: "member",
      createdAt: new Date("2026-08-01T00:00:00Z"),
    });
    await modules.competitions.membershipRepository.add({
      organizationId: performanceScope.organizationId,
      competitionId: performanceScope.competitionId,
      actorId: PERFORMANCE_HOME_CAPTAIN,
      role: "captain",
      createdAt: new Date("2026-08-01T00:00:00Z"),
    });
    const grantStats = await app.request("/api/v1/authorization/grants", {
      method: "PUT",
      headers: serviceHeaders("actor-1"),
      body: JSON.stringify({
        targetActorId: PERFORMANCE_HOME_CAPTAIN,
        organizationId: performanceScope.organizationId,
        competitionId: performanceScope.competitionId,
        permission: "statistics.read",
        effect: "allow",
        scopeType: "competition",
        scopeId: performanceScope.competitionId,
      }),
    });
    expect(grantStats.status).toBe(200);
    const captainStandingsRes = await app.request(URL, {
      headers: serviceHeaders(PERFORMANCE_HOME_CAPTAIN),
    });
    expect(captainStandingsRes.status).toBe(200);
    const captainStandings = getCompetitionStandingsResponseSchema.parse(
      await captainStandingsRes.json(),
    );
    // Both statistical rows remain, while rival teamName stays null without teams.roster.read.
    expect(captainStandings.standings?.rows.map((row) => [row.teamId, row.teamName])).toEqual([
      ["team-a", "team-a"],
      ["team-b", null],
    ]);

    const captainRes = await app.request(rankingsUrl, {
      headers: serviceHeaders(PERFORMANCE_HOME_CAPTAIN),
    });
    expect(captainRes.status).toBe(200);
    const captainBody = getCompetitionRankingsResponseSchema.parse(await captainRes.json());
    expect(captainBody.rankings[0]?.namesRestricted).toBe("some");
    expect(captainBody.rankings[0]?.rows).toEqual([
      expect.objectContaining({ teamId: "team-a", teamName: "team-a" }),
      expect.objectContaining({
        teamId: "team-b",
        teamName: null,
        playerDisplayName: null,
      }),
    ]);

    // Explicitly denying competitions.participants.read hides all standings team names while
    // keeping every statistical row intact (ADR-0017 parity with team-management).
    const denyParticipants = await app.request("/api/v1/authorization/grants", {
      method: "PUT",
      headers: serviceHeaders("actor-1"),
      body: JSON.stringify({
        targetActorId: PERFORMANCE_HOME_CAPTAIN,
        organizationId: performanceScope.organizationId,
        competitionId: performanceScope.competitionId,
        permission: "competitions.participants.read",
        effect: "deny",
        scopeType: "competition",
        scopeId: performanceScope.competitionId,
      }),
    });
    expect(denyParticipants.status).toBe(200);
    const deniedNamesStandings = getCompetitionStandingsResponseSchema.parse(
      await (await app.request(URL, { headers: serviceHeaders(PERFORMANCE_HOME_CAPTAIN) })).json(),
    );
    expect(deniedNamesStandings.standings?.rows.map((row) => [row.teamId, row.teamName])).toEqual([
      ["team-a", null],
      ["team-b", null],
    ]);

    // Cursor pagination: page 1 -> page 2 -> done; cursor without kind -> 400; stale revision -> 409.
    const page1Res = await app.request(`${rankingsUrl}&limit=1`, {
      headers: serviceHeaders("actor-1"),
    });
    expect(page1Res.status).toBe(200);
    const page1 = getCompetitionRankingsResponseSchema.parse(await page1Res.json());
    expect(page1.rankings[0]?.rows.map((r) => r.position)).toEqual([1]);
    const cursor = page1.rankings[0]?.nextCursor;
    expect(typeof cursor).toBe("string");

    const page2Res = await app.request(
      `${rankingsUrl}&limit=1&cursor=${encodeURIComponent(cursor!)}`,
      { headers: serviceHeaders("actor-1") },
    );
    expect(page2Res.status).toBe(200);
    const page2 = getCompetitionRankingsResponseSchema.parse(await page2Res.json());
    expect(page2.rankings[0]?.rows.map((r) => r.position)).toEqual([2]);
    expect(page2.rankings[0]?.nextCursor).toBeNull();

    const withoutKind = await app.request(
      `/api/v1/organizations/organization-1/competitions/competition-1/rankings?cursor=${encodeURIComponent(cursor!)}`,
      { headers: serviceHeaders("actor-1") },
    );
    expect(withoutKind.status).toBe(400);

    // Advance snapshot revision -> old cursor must fail with 409 statistics.ranking_cursor_stale.
    await saveSnapshot(2);
    const stale = await app.request(
      `${rankingsUrl}&limit=1&cursor=${encodeURIComponent(cursor!)}`,
      { headers: serviceHeaders("actor-1") },
    );
    expect(stale.status).toBe(409);
    expect(apiErrorSchema.parse(await stale.json()).code).toBe("statistics.ranking_cursor_stale");
    expect(asActorId("actor-1")).toBeDefined();
  });
});
