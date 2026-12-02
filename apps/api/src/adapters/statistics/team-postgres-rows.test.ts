import { describe, expect, it } from "vite-plus/test";
import { contributionRow, twoSlotSeriesRows } from "./team-contribution-row.fixture.ts";
import {
  rehydrateStandingSnapshot,
  rehydrateTeamContribution,
  rehydrateTeamContributions,
} from "./team-postgres-rows.ts";

describe("rehydrateTeamContribution", () => {
  it("prefers a resolution_mode column over the id suffix", () => {
    expect(
      rehydrateTeamContribution(
        contributionRow({
          id: "result-1:1:1:home:independent_matches",
          resolution_mode: "aggregate_score",
        }),
      ).resolutionMode,
    ).toBe("aggregate_score");
  });

  it("reads the frozen mode from the contribution id when the column is absent", () => {
    expect(
      rehydrateTeamContribution(
        contributionRow({
          id: "result-1:1:1:home:aggregate_score",
          resolution_mode: null,
        }),
      ).resolutionMode,
    ).toBe("aggregate_score");
  });

  it("uses frozen id suffix over a historical stage fallback", () => {
    expect(
      rehydrateTeamContribution(
        contributionRow({
          id: "result-1:1:1:home:independent_matches",
          resolution_mode: null,
        }),
        "aggregate_score",
      ).resolutionMode,
    ).toBe("independent_matches");
  });

  it("uses encounter stage rules when a pre-PR row has no frozen mode", () => {
    expect(
      rehydrateTeamContribution(
        contributionRow({
          id: "result-1:1:1:home",
          resolution_mode: null,
        }),
        "independent_matches",
      ).resolutionMode,
    ).toBe("independent_matches");
  });

  it("fails when a pre-PR row has no frozen mode and no encounter stage rules", () => {
    expect(() =>
      rehydrateTeamContribution(
        contributionRow({
          id: "result-1:1:1:home",
          resolution_mode: null,
        }),
      ),
    ).toThrow(/missing frozen resolutionMode and encounter stage rules/);
  });
});

describe("rehydrateTeamContributions", () => {
  it("does not infer aggregate_score from slot 2 when stage rules are independent", () => {
    const contributions = rehydrateTeamContributions(
      twoSlotSeriesRows(),
      new Map([["encounter-two-slot", "independent_matches"]]),
    );

    expect(contributions.map((row) => row.resolutionMode)).toEqual([
      "independent_matches",
      "independent_matches",
      "independent_matches",
      "independent_matches",
    ]);
  });
});

describe("rehydrateStandingSnapshot", () => {
  const legacyRow = {
    position: 1,
    teamId: "team-1",
    played: 2,
    wins: 1,
    draws: 1,
    losses: 0,
    goalsFor: 3,
    goalsAgainst: 1,
    goalDifference: 2,
    points: 4,
  };
  const snapshotRow = (rows: readonly object[]) => ({
    competition_id: "competition-1",
    organization_id: "organization-1",
    formula_version: "points-gd-gf-v1",
    rows: JSON.stringify(rows),
    source_revision_max: 1,
    updated_at: "2026-08-13T12:00:00.000Z",
  });

  it("reads a snapshot written before form existed with an empty form", () => {
    expect(rehydrateStandingSnapshot(snapshotRow([legacyRow])).tables[0]?.rows).toEqual([
      { ...legacyRow, form: [] },
    ]);
  });

  it("keeps the stored form", () => {
    expect(
      rehydrateStandingSnapshot(snapshotRow([{ ...legacyRow, form: ["draw", "win"] }])).tables[0]
        ?.rows[0]?.form,
    ).toEqual(["draw", "win"]);
  });

  it("reads a v1 snapshot as one table without stage until it is rebuilt (#359)", () => {
    const snapshot = rehydrateStandingSnapshot(snapshotRow([legacyRow]));
    expect(snapshot.formulaVersion).toBe("points-gd-gf-v1");
    expect(snapshot.tables).toEqual([
      expect.objectContaining({ stageId: null, stageKind: null, groupId: null, groupLabel: null }),
    ]);
  });

  it("reads the stage and group tables of a v2 snapshot", () => {
    const table = (groupId: string, groupLabel: string) => ({
      stageId: "plan-1:stage:1",
      stageKind: "groups",
      stageOrder: 1,
      groupId,
      groupLabel,
      rows: [{ ...legacyRow, form: ["win"] }],
    });
    const snapshot = rehydrateStandingSnapshot({
      ...snapshotRow([]),
      formula_version: "points-gd-gf-v2",
      tables: JSON.stringify([table("group-1", "A"), table("group-2", "B")]),
    });
    expect(snapshot.tables.map((stored) => [stored.groupLabel, stored.rows[0]?.teamId])).toEqual([
      ["A", "team-1"],
      ["B", "team-1"],
    ]);
  });

  it("refuses an unknown formula", () => {
    expect(() =>
      rehydrateStandingSnapshot({ ...snapshotRow([]), formula_version: "points-v0" }),
    ).toThrow(RangeError);
  });
});
