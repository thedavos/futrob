import { describe, expect, it } from "vite-plus/test";
import type {
  CompetitionStandingSnapshotDto,
  CompetitionStandingTableDto,
} from "@futrob/api-contracts";
import {
  leaderComparison,
  standingsSummary,
  standingsTableRows,
  swissStandingsProgress,
  teamNamesFrom,
} from "./competition-standings-model.ts";

const row = (
  position: number,
  teamId: string,
  overrides: Partial<CompetitionStandingSnapshotDto["rows"][number]> = {},
) => ({
  position,
  teamId,
  played: 1,
  wins: 1,
  draws: 0,
  losses: 0,
  goalsFor: 2,
  goalsAgainst: 1,
  goalDifference: 1,
  points: 3,
  form: [],
  ...overrides,
});

const snapshot: CompetitionStandingSnapshotDto = {
  competitionId: "c1",
  organizationId: "o1",
  formulaVersion: "points-gd-gf-v1",
  tables: [],
  rows: [row(1, "b"), row(2, "a"), row(3, "gone")],
  sourceRevisionMax: 1,
  updatedAt: "2026-10-12T01:00:00.000Z",
  playoffSpots: null,
  swiss: null,
};

const table: CompetitionStandingTableDto = {
  stageId: "stage-1",
  stageKind: "league",
  stageOrder: 1,
  groupId: null,
  groupLabel: null,
  qualifyingSpots: null,
  rows: snapshot.rows,
};

describe("leaderComparison", () => {
  it("describes the first distinct figure for the official top two", () => {
    const first = row(1, "b", { goalDifference: 3, goalsFor: 5 });
    const second = row(2, "a", { goalDifference: 2, goalsFor: 4 });
    expect(leaderComparison({ ...snapshot, rows: [first, second] })).toEqual({
      field: "goalDifference",
      first: 3,
      second: 2,
    });
    expect(
      leaderComparison({ ...snapshot, rows: [first, { ...second, goalDifference: 3 }] }),
    ).toEqual({ field: "goalsFor", first: 5, second: 4 });
    expect(leaderComparison({ ...snapshot, rows: [{ ...first, points: 4 }, second] })).toBeNull();
    expect(leaderComparison(snapshot)).toBeNull();
  });
  it("uses Buchholz before goals and does not guess a missing Swiss score", () => {
    const swiss = { buchholz: 6, byes: 0, withdrawn: false };
    const first = row(1, "b", { swiss });
    const stage = { ...snapshot, formulaVersion: "swiss-points-buchholz-gd-gf-v1" as const };
    expect(
      leaderComparison({
        ...stage,
        rows: [first, row(2, "a", { swiss: { ...swiss, buchholz: 5 }, goalDifference: 5 })],
      }),
    ).toEqual({ field: "buchholz", first: 6, second: 5 });
    expect(
      leaderComparison({ ...stage, rows: [first, row(2, "a", { goalDifference: 0 })] }),
    ).toBeNull();
  });
  it("does not compare group winners or use legacy rows in place of the current table", () => {
    const group = {
      ...table,
      stageKind: "groups" as const,
      rows: [row(1, "b", { goalDifference: 3 }), row(2, "a")],
    };
    expect(leaderComparison({ ...snapshot, tables: [group] })).toBeNull();
    expect(leaderComparison({ ...snapshot, tables: [group, group] })).toBeNull();
    expect(leaderComparison({ ...snapshot, tables: [{ ...group, stageKind: "league" }] })).toEqual({
      field: "goalDifference",
      first: 3,
      second: 1,
    });
  });
});

describe("swissStandingsProgress", () => {
  const swiss = { roundsTotal: 5, roundsCompleted: 2, currentRound: 3, isFinal: false };

  it("is null outside the Swiss format", () => {
    expect(swissStandingsProgress(null)).toBeNull();
  });

  it("names the round being played", () => {
    expect(swissStandingsProgress(swiss)).toEqual({ kind: "round", current: 3, total: 5 });
  });

  it("says final once every round is settled, even if the plan shrank", () => {
    expect(
      swissStandingsProgress({ ...swiss, roundsTotal: 3, roundsCompleted: 3, isFinal: true }),
    ).toEqual({ kind: "final" });
  });

  it("does not invent a current round between two rounds", () => {
    expect(swissStandingsProgress({ ...swiss, currentRound: null })).toEqual({
      kind: "between",
      completed: 2,
      total: 5,
    });
  });
});

describe("standings rows", () => {
  it("keeps the server order and never shows an id as a name", () => {
    const names = {
      kind: "ready",
      byId: teamNamesFrom([
        { id: "a", name: "A FC" },
        { id: "b", name: "B FC" },
      ]),
    } as const;
    expect(standingsTableRows(table, names).map((r) => [r.row.position, r.team])).toEqual([
      [1, { kind: "name", value: "B FC" }],
      [2, { kind: "name", value: "A FC" }],
      [3, { kind: "unresolved" }],
    ]);
  });

  it("marks names loading or unavailable without hiding the figures", () => {
    expect(standingsTableRows(table, { kind: "loading" })[0]?.team).toEqual({ kind: "loading" });
    expect(standingsTableRows(table, { kind: "unavailable" })[0]?.team).toEqual({
      kind: "unresolved",
    });
  });

  it("highlights only the leader without a playoff cut, and the playoff zone when a cut exists", () => {
    const names = { kind: "unavailable" } as const;
    expect(standingsTableRows(table, names).map((r) => r.inHighlightedZone)).toEqual([
      true,
      false,
      false,
    ]);
    expect(
      standingsTableRows({ ...table, qualifyingSpots: 2 }, names).map((r) => [
        r.inHighlightedZone,
        r.lastAboveCut,
      ]),
    ).toEqual([
      [true, false],
      [true, true],
      [false, false],
    ]);
  });
});

describe("standingsSummary", () => {
  it("derives leader gap, best attack, best defense and computed result count from rows", () => {
    const summary = standingsSummary({
      ...snapshot,
      rows: [
        row(1, "rv", { played: 7, goalsFor: 15, goalsAgainst: 7, points: 18 }),
        row(2, "dl", { played: 7, goalsFor: 12, goalsAgainst: 8, points: 11 }),
        row(3, "sq", { played: 5, goalsFor: 4, goalsAgainst: 7, points: 3 }),
      ],
    });
    expect(summary).toEqual({
      leader: { teamId: "rv", points: 18, leadOverSecond: 7 },
      bestAttack: { value: 15, perMatch: 15 / 7, teamIds: ["rv"] },
      bestDefense: { value: 7, perMatch: 1, teamIds: ["rv", "sq"] },
      computedResults: 9,
      teamCount: 3,
      tableCount: 1,
    });
  });

  it("counts a two-leg aggregate series as one computed result, not two official matches", () => {
    // The projection adds `played: 1` per team once both approved slots of the series resolve.
    const summary = standingsSummary({
      ...snapshot,
      rows: [
        row(1, "home", { played: 1, wins: 1, goalsFor: 4, goalsAgainst: 3, points: 3 }),
        row(2, "away", { played: 1, wins: 0, losses: 1, goalsFor: 3, goalsAgainst: 4, points: 0 }),
      ],
    });
    expect(summary.computedResults).toBe(1);
  });

  it("avoids fabricating best attack/defense when no team has played a match", () => {
    const summary = standingsSummary({
      ...snapshot,
      rows: [
        row(1, "a", { played: 0, wins: 0, goalsFor: 0, goalsAgainst: 0, points: 0 }),
        row(2, "b", { played: 0, wins: 0, goalsFor: 0, goalsAgainst: 0, points: 0 }),
      ],
    });
    expect(summary).toEqual({
      leader: { teamId: "a", points: 0, leadOverSecond: 0 },
      bestAttack: null,
      bestDefense: null,
      computedResults: 0,
      teamCount: 2,
      tableCount: 1,
    });
  });

  it("spans every group for attack, defense and results but names no single leader (#359)", () => {
    const group = (groupId: string, rows: CompetitionStandingTableDto["rows"]) => ({
      ...table,
      stageKind: "groups" as const,
      groupId,
      groupLabel: groupId,
      qualifyingSpots: 1,
      rows,
    });
    const summary = standingsSummary({
      ...snapshot,
      rows: [],
      tables: [
        group("A", [
          row(1, "a1", { goalsFor: 5, goalsAgainst: 0 }),
          row(2, "a2", { wins: 0, losses: 1, goalsFor: 0, goalsAgainst: 5, points: 0 }),
        ]),
        group("B", [
          row(1, "b1", { goalsFor: 7, goalsAgainst: 1 }),
          row(2, "b2", { wins: 0, losses: 1, goalsFor: 1, goalsAgainst: 7, points: 0 }),
        ]),
      ],
    });
    expect(summary).toMatchObject({
      leader: null,
      bestAttack: { value: 7, teamIds: ["b1"] },
      bestDefense: { value: 0, teamIds: ["a1"] },
      computedResults: 2,
      teamCount: 4,
      tableCount: 2,
    });
  });

  it("marks each group's own cut", () => {
    const rows = standingsTableRows(
      { ...table, stageKind: "groups", groupId: "A", groupLabel: "A", qualifyingSpots: 1 },
      { kind: "unavailable" },
    );
    expect(rows.map((r) => r.lastAboveCut)).toEqual([true, false, false]);
  });
});
