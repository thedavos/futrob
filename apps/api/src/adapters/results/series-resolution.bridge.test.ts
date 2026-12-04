import { generateFixturePlan } from "@futrob/scheduling";
import { asCompetitionId, asEncounterId, asOrganizationId, asTeamId } from "@futrob/shared-kernel";
import { describe, expect, it } from "vite-plus/test";
import { FixtureSeriesResolutionReader } from "./series-resolution.bridge.ts";

const organizationId = asOrganizationId("org-1");
const competitionId = asCompetitionId("competition-1");

function plan(format: "league" | "knockout") {
  return generateFixturePlan({
    organizationId,
    competitionId,
    generationVersion: 1,
    rulesVersion: 1,
    format,
    timeZone: "America/Lima",
    startsAt: new Date("2026-09-01T01:00:00.000Z"),
    roundIntervalDays: 7,
    officialMatchCounts: { regular: 1, knockout: 2 },
    resolutionModes: { regular: "aggregate_score", knockout: "independent_matches" },
    seed: [asTeamId("team-a"), asTeamId("team-b")],
    homeAndAway: false,
  });
}

describe("FixtureSeriesResolutionReader", () => {
  it("reads the series rule the bracket advances the Encounter with", async () => {
    const knockout = plan("knockout");
    const encounter = knockout.stages[0]!.rounds[0]!.encounters[0]!;
    const reader = new FixtureSeriesResolutionReader({ listActive: async () => [knockout] });

    expect(await reader.find({ organizationId, competitionId, encounterId: encounter.id })).toBe(
      "independent_matches",
    );
  });

  it("reads null for an Encounter outside the active plans", async () => {
    const reader = new FixtureSeriesResolutionReader({ listActive: async () => [plan("league")] });

    expect(
      await reader.find({ organizationId, competitionId, encounterId: asEncounterId("other") }),
    ).toBeNull();
  });
});
