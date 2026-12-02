import { describe, expect, it } from "vite-plus/test";
import { createApp } from "@/app.ts";
import { createModules } from "@/di/create-modules.ts";
import { expectMatchesOpenApi } from "@/http/contract/openapi-contract.ts";
import { INTERNAL_JOB_SECRET, serviceHeaders, stubFetch } from "@/http/http-app.harness.ts";
import {
  competitionStandingRowSchema,
  getCompetitionStandingsResponseSchema,
} from "@futrob/api-contracts";
import { COMPETITION_STANDING_FORMULA_VERSION } from "@futrob/statistics";
import { z } from "zod";
import { generateFixturePlan } from "@futrob/scheduling";
import {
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

  it("returns each team's form and the playoff cut of a league-playoffs fixture", async () => {
    const { app, modules } = await standingsApp();
    await seedPerformanceResults(modules);

    const withoutFixture = await app.request(URL, { headers: serviceHeaders("actor-1") });
    expect(withoutFixture.status).toBe(200);
    await expectMatchesOpenApi(withoutFixture.clone(), "get", PATH);
    const stored = await modules.statistics.ports.standings.findByCompetition(
      performanceScope.competitionId,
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
});
