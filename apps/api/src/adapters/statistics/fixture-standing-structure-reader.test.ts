import { generateFixturePlan, type FixturePlan } from "@futrob/scheduling";
import {
  asCompetitionId,
  asOrganizationId,
  asTeamId,
  type CompetitionId,
} from "@futrob/shared-kernel";
import { describe, expect, it } from "vite-plus/test";
import { FixtureStandingStructureReader, groupLabel } from "./fixture-standing-structure-reader.ts";

const organizationId = asOrganizationId("organization-1");
const competitionId = asCompetitionId("competition-1");
const seed = ["a", "b", "c", "d", "e", "f", "g", "h"].map((id) => asTeamId(`team-${id}`));

function plan(
  format: FixturePlan["format"],
  extra: {
    readonly playoffs?: { teamCount: number };
    readonly generationVersion?: number;
    readonly seed?: typeof seed;
  } = {},
): FixturePlan {
  return generateFixturePlan({
    organizationId,
    competitionId,
    generationVersion: extra.generationVersion ?? 1,
    rulesVersion: 1,
    format,
    timeZone: "America/Lima",
    startsAt: new Date("2026-09-01T01:00:00.000Z"),
    roundIntervalDays: 7,
    officialMatchCounts: { regular: 1, knockout: 1 },
    resolutionModes: { regular: "independent_matches", knockout: "independent_matches" },
    seed: extra.seed ?? seed.slice(0, 6),
    homeAndAway: false,
    ...(format === "groups-knockout" ? { groups: { count: 2, qualifiersPerGroup: 2 } } : {}),
    ...(format === "swiss" ? { swiss: { rounds: 3 } } : {}),
    ...(extra.playoffs ? { playoffs: extra.playoffs } : {}),
  });
}

function reader(plans: readonly FixturePlan[]) {
  return new FixtureStandingStructureReader({
    fixturePlans: {
      async listActive(org, competition: CompetitionId) {
        return plans.filter(
          (stored) => stored.organizationId === org && stored.competitionId === competition,
        );
      },
    },
  });
}

const encountersOf = (fixture: FixturePlan, kind: FixturePlan["stages"][number]["kind"]) =>
  fixture.stages
    .filter((stage) => stage.kind === kind)
    .flatMap((stage) => stage.rounds.flatMap((round) => round.encounters.map(({ id }) => id)));

describe("FixtureStandingStructureReader", () => {
  it("gives a league-playoffs plan one league table with the playoff size as its cut", async () => {
    const fixture = plan("league-playoffs", { playoffs: { teamCount: 4 } });
    const structure = await reader([fixture]).find(organizationId, competitionId);

    expect(structure?.tables).toHaveLength(1);
    expect(structure?.tables[0]).toMatchObject({
      stageKind: "league",
      groupId: null,
      groupLabel: null,
      qualifyingSpots: 4,
    });
    expect(new Set(structure?.tables[0]?.teamIds)).toEqual(new Set(seed.slice(0, 6)));
    // Playoffs Encounters never score in the league table.
    expect(structure?.tables[0]?.encounterIds).toEqual(encountersOf(fixture, "league"));
  });

  it("counts seeds that get a bye in an uneven playoff bracket", async () => {
    const structure = await reader([plan("league-playoffs", { playoffs: { teamCount: 3 } })]).find(
      organizationId,
      competitionId,
    );
    expect(structure?.tables[0]?.qualifyingSpots).toBe(3);
  });

  it("keeps the cut once ranked Teams have advanced into the bracket", async () => {
    const generated = plan("league-playoffs", { playoffs: { teamCount: 4 } });
    const advanced: FixturePlan = {
      ...generated,
      stages: generated.stages.map((stage) => ({
        ...stage,
        rounds: stage.rounds.map((round) => ({
          ...round,
          encounters: round.encounters.map((encounter) => ({
            ...encounter,
            home:
              encounter.home.kind === "stage-rank"
                ? { kind: "team", teamId: seed[0]!, advancedFrom: encounter.home }
                : encounter.home,
          })),
        })),
      })),
    };

    const structure = await reader([advanced]).find(organizationId, competitionId);
    expect(structure?.tables[0]?.qualifyingSpots).toBe(4);
  });

  it("gives each group its own table, letter and cut, and leaves the knockout out", async () => {
    const fixture = plan("groups-knockout", { seed });
    const structure = await reader([fixture]).find(organizationId, competitionId);

    expect(
      structure?.tables.map(({ stageKind, groupId, groupLabel, qualifyingSpots, teamIds }) => ({
        stageKind,
        groupId,
        groupLabel,
        qualifyingSpots,
        teams: teamIds.length,
      })),
    ).toEqual([
      { stageKind: "groups", groupId: "group-1", groupLabel: "A", qualifyingSpots: 2, teams: 4 },
      { stageKind: "groups", groupId: "group-2", groupLabel: "B", qualifyingSpots: 2, teams: 4 },
    ]);
    const tabled = new Set(structure?.tables.flatMap((table) => table.encounterIds));
    expect(encountersOf(fixture, "knockout").some((id) => tabled.has(id))).toBe(false);
    expect(new Set(encountersOf(fixture, "groups"))).toEqual(tabled);
  });

  it("lists every seeded Team in the Swiss table", async () => {
    const structure = await reader([plan("swiss", { seed: seed.slice(0, 5) })]).find(
      organizationId,
      competitionId,
    );
    expect(structure?.tables).toHaveLength(1);
    expect(structure?.tables[0]).toMatchObject({ stageKind: "swiss", qualifyingSpots: null });
    expect(new Set(structure?.tables[0]?.teamIds)).toEqual(new Set(seed.slice(0, 5)));
  });

  it("has no table for a knockout plan", async () => {
    await expect(reader([plan("knockout")]).find(organizationId, competitionId)).resolves.toEqual({
      tables: [],
    });
  });

  it("has no cut in a league without playoffs", async () => {
    const structure = await reader([plan("league")]).find(organizationId, competitionId);
    expect(structure?.tables[0]?.qualifyingSpots).toBeNull();
  });

  it("uses the latest active generation", async () => {
    const structure = await reader([
      plan("league-playoffs", { playoffs: { teamCount: 4 }, generationVersion: 1 }),
      plan("league-playoffs", { playoffs: { teamCount: 2 }, generationVersion: 2 }),
    ]).find(organizationId, competitionId);
    expect(structure?.tables[0]?.qualifyingSpots).toBe(2);
  });

  it("has no structure before a fixture exists", async () => {
    await expect(reader([]).find(organizationId, competitionId)).resolves.toBeNull();
  });

  it("names groups past Z with two letters", () => {
    expect([0, 1, 25, 26, 27, 51, 52].map(groupLabel)).toEqual([
      "A",
      "B",
      "Z",
      "AA",
      "AB",
      "AZ",
      "BA",
    ]);
  });
});
