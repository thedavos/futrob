import { describe, expect, it } from "vite-plus/test";
import { asCompetitionId, asEncounterId, asOrganizationId, asTeamId } from "@futrob/shared-kernel";
import {
  officialSlotKey,
  type TeamMatchContribution,
} from "../entities/team-match-contribution.ts";
import type { CompetitionStandingSnapshot } from "../entities/competition-standing-snapshot.ts";
import type {
  CompetitionStandingStructure,
  CompetitionStandingTableStructure,
} from "../ports/competition-standing-structure-reader.port.ts";
import { buildCompetitionStandings } from "./build-competition-standings.ts";

describe("buildCompetitionStandings", () => {
  it("counts each official slot as a table match under independent_matches", () => {
    const snapshot = buildCompetitionStandings({
      competitionId: asCompetitionId("competition-1"),
      organizationId: asOrganizationId("organization-1"),
      contributions: [
        team({ officialSlot: 1, goalsFor: 1, goalsAgainst: 0 }),
        team({
          officialSlot: 2,
          side: "home",
          goalsFor: 0,
          goalsAgainst: 2,
        }),
        team({
          officialSlot: 1,
          side: "away",
          teamId: asTeamId("away-team"),
          externalClubId: "club-2",
          goalsFor: 0,
          goalsAgainst: 1,
        }),
        team({
          officialSlot: 2,
          side: "away",
          teamId: asTeamId("away-team"),
          externalClubId: "club-2",
          goalsFor: 2,
          goalsAgainst: 0,
        }),
      ],
      pointsRules: {
        winPoints: 3,
        drawPoints: 1,
        lossPoints: 0,
        resolutionMode: "independent_matches",
      },
      occurredAtBySlot: new Map(),
      updatedAt: new Date("2026-08-13T12:00:00.000Z"),
    });

    expect(rowsOf(snapshot).find((row) => row.teamId === asTeamId("home-team"))).toMatchObject({
      played: 2,
      wins: 1,
      losses: 1,
      points: 3,
      goalsFor: 1,
      goalsAgainst: 2,
    });
  });

  it("subtracts active point deductions and reorders the table by the remaining points", () => {
    const snapshot = buildCompetitionStandings({
      competitionId: asCompetitionId("competition-1"),
      organizationId: asOrganizationId("organization-1"),
      contributions: [
        team({ officialSlot: 1, goalsFor: 2, goalsAgainst: 0 }),
        team({
          officialSlot: 1,
          side: "away",
          teamId: asTeamId("away-team"),
          externalClubId: "club-2",
          goalsFor: 0,
          goalsAgainst: 2,
        }),
      ],
      pointsRules: {
        winPoints: 3,
        drawPoints: 1,
        lossPoints: 0,
        resolutionMode: "independent_matches",
      },
      pointDeductions: [
        { teamId: asTeamId("home-team"), points: 2 },
        { teamId: asTeamId("home-team"), points: 2 },
      ],
      occurredAtBySlot: new Map(),
      updatedAt: new Date("2026-11-10T12:00:00.000Z"),
    });

    expect(
      rowsOf(snapshot).map(({ position, teamId, played, wins, points, pointsDeducted }) => ({
        position,
        teamId,
        played,
        wins,
        points,
        pointsDeducted,
      })),
    ).toEqual([
      { position: 1, teamId: "away-team", played: 1, wins: 0, points: 0, pointsDeducted: 0 },
      { position: 2, teamId: "home-team", played: 1, wins: 1, points: -1, pointsDeducted: 4 },
    ]);
  });

  it("lists a sanctioned Team that has not played yet with its negative points", () => {
    const snapshot = buildCompetitionStandings({
      competitionId: asCompetitionId("competition-1"),
      organizationId: asOrganizationId("organization-1"),
      contributions: [],
      pointsRules: {
        winPoints: 3,
        drawPoints: 1,
        lossPoints: 0,
        resolutionMode: "independent_matches",
      },
      pointDeductions: [{ teamId: asTeamId("idle-team"), points: 3 }],
      occurredAtBySlot: new Map(),
      updatedAt: new Date("2026-11-10T12:00:00.000Z"),
    });

    expect(rowsOf(snapshot)).toEqual([
      expect.objectContaining({ teamId: "idle-team", played: 0, points: -3, pointsDeducted: 3 }),
    ]);
  });

  it("scores a two-leg aggregate_score encounter as one table match", () => {
    const snapshot = buildCompetitionStandings({
      competitionId: asCompetitionId("competition-1"),
      organizationId: asOrganizationId("organization-1"),
      contributions: [
        team({
          officialSlot: 1,
          goalsFor: 1,
          goalsAgainst: 0,
          resolutionMode: "aggregate_score",
        }),
        team({
          officialSlot: 2,
          goalsFor: 0,
          goalsAgainst: 2,
          resolutionMode: "aggregate_score",
        }),
        team({
          officialSlot: 1,
          side: "away",
          teamId: asTeamId("away-team"),
          externalClubId: "club-2",
          goalsFor: 0,
          goalsAgainst: 1,
          resolutionMode: "aggregate_score",
        }),
        team({
          officialSlot: 2,
          side: "away",
          teamId: asTeamId("away-team"),
          externalClubId: "club-2",
          goalsFor: 2,
          goalsAgainst: 0,
          resolutionMode: "aggregate_score",
        }),
      ],
      pointsRules: {
        winPoints: 3,
        drawPoints: 1,
        lossPoints: 0,
        resolutionMode: "independent_matches",
      },
      occurredAtBySlot: new Map(),
      updatedAt: new Date("2026-08-13T12:00:00.000Z"),
    });

    expect(rowsOf(snapshot)).toEqual([
      expect.objectContaining({
        position: 1,
        teamId: asTeamId("away-team"),
        played: 1,
        wins: 1,
        draws: 0,
        losses: 0,
        goalsFor: 2,
        goalsAgainst: 1,
        goalDifference: 1,
        points: 3,
      }),
      expect.objectContaining({
        position: 2,
        teamId: asTeamId("home-team"),
        played: 1,
        wins: 0,
        draws: 0,
        losses: 1,
        goalsFor: 1,
        goalsAgainst: 2,
        goalDifference: -1,
        points: 0,
      }),
    ]);
  });

  it("mixed-league-playoffs-pj counts one league match plus one aggregate playoff as PJ 2", () => {
    const snapshot = buildCompetitionStandings({
      competitionId: asCompetitionId("competition-1"),
      organizationId: asOrganizationId("organization-1"),
      contributions: [
        team({
          encounterId: asEncounterId("encounter-regular"),
          officialSlot: 1,
          goalsFor: 1,
          goalsAgainst: 0,
          resolutionMode: "independent_matches",
        }),
        team({
          encounterId: asEncounterId("encounter-regular"),
          officialSlot: 1,
          side: "away",
          teamId: asTeamId("away-team"),
          externalClubId: "club-2",
          goalsFor: 0,
          goalsAgainst: 1,
          resolutionMode: "independent_matches",
        }),
        team({
          encounterId: asEncounterId("encounter-knockout"),
          officialSlot: 1,
          goalsFor: 1,
          goalsAgainst: 0,
          resolutionMode: "aggregate_score",
        }),
        team({
          encounterId: asEncounterId("encounter-knockout"),
          officialSlot: 2,
          goalsFor: 0,
          goalsAgainst: 2,
          resolutionMode: "aggregate_score",
        }),
        team({
          encounterId: asEncounterId("encounter-knockout"),
          officialSlot: 1,
          side: "away",
          teamId: asTeamId("away-team"),
          externalClubId: "club-2",
          goalsFor: 0,
          goalsAgainst: 1,
          resolutionMode: "aggregate_score",
        }),
        team({
          encounterId: asEncounterId("encounter-knockout"),
          officialSlot: 2,
          side: "away",
          teamId: asTeamId("away-team"),
          externalClubId: "club-2",
          goalsFor: 2,
          goalsAgainst: 0,
          resolutionMode: "aggregate_score",
        }),
      ],
      pointsRules: {
        winPoints: 3,
        drawPoints: 1,
        lossPoints: 0,
        resolutionMode: "independent_matches",
      },
      occurredAtBySlot: new Map(),
      updatedAt: new Date("2026-08-13T12:00:00.000Z"),
    });

    expect(rowsOf(snapshot).find((row) => row.teamId === asTeamId("home-team"))).toMatchObject({
      played: 2,
      wins: 1,
      losses: 1,
      points: 3,
      goalsFor: 2,
      goalsAgainst: 2,
    });
  });

  it("scores a league win at 3 and a playoff win at 5 in the same table", () => {
    const snapshot = buildCompetitionStandings({
      competitionId: asCompetitionId("competition-1"),
      organizationId: asOrganizationId("organization-1"),
      contributions: [
        team({
          encounterId: asEncounterId("encounter-regular"),
          officialSlot: 1,
          goalsFor: 1,
          goalsAgainst: 0,
        }),
        team({
          encounterId: asEncounterId("encounter-regular"),
          officialSlot: 1,
          side: "away",
          teamId: asTeamId("away-team"),
          externalClubId: "club-2",
          goalsFor: 0,
          goalsAgainst: 1,
        }),
        team({
          encounterId: asEncounterId("encounter-knockout"),
          officialSlot: 1,
          goalsFor: 1,
          goalsAgainst: 0,
        }),
        team({
          encounterId: asEncounterId("encounter-knockout"),
          officialSlot: 1,
          side: "away",
          teamId: asTeamId("away-team"),
          externalClubId: "club-2",
          goalsFor: 0,
          goalsAgainst: 1,
        }),
      ],
      pointsRules: {
        winPoints: 3,
        drawPoints: 1,
        lossPoints: 0,
        resolutionMode: "independent_matches",
      },
      pointsByEncounter: new Map([
        [
          "encounter-regular",
          {
            winPoints: 3,
            drawPoints: 1,
            lossPoints: 0,
            resolutionMode: "independent_matches",
          },
        ],
        [
          "encounter-knockout",
          {
            winPoints: 5,
            drawPoints: 1,
            lossPoints: 0,
            resolutionMode: "independent_matches",
          },
        ],
      ]),
      occurredAtBySlot: new Map(),
      updatedAt: new Date("2026-08-13T12:00:00.000Z"),
    });

    expect(rowsOf(snapshot).find((row) => row.teamId === asTeamId("home-team"))).toMatchObject({
      played: 2,
      wins: 2,
      points: 8,
    });
  });

  describe("form", () => {
    it("lists the team's results oldest first, whatever the input order", () => {
      const contributions = [
        team({ encounterId: asEncounterId("e-1"), officialSlot: 1, goalsFor: 2, goalsAgainst: 0 }),
        team({ encounterId: asEncounterId("e-2"), officialSlot: 1, goalsFor: 0, goalsAgainst: 1 }),
        team({ encounterId: asEncounterId("e-3"), officialSlot: 1, goalsFor: 1, goalsAgainst: 1 }),
      ];
      const snapshot = standings(contributions, [
        [contributions[0]!, "2026-03-03T20:00:00.000Z"],
        [contributions[1]!, "2026-03-01T20:00:00.000Z"],
        [contributions[2]!, "2026-03-02T20:00:00.000Z"],
      ]);

      expect(formOf(snapshot, "home-team")).toEqual(["loss", "draw", "win"]);
    });

    it("keeps only the latest five results", () => {
      const outcomes: [number, number][] = [
        [1, 0],
        [1, 0],
        [0, 3],
        [2, 2],
        [1, 0],
        [0, 1],
        [4, 1],
      ];
      const contributions = outcomes.map(([goalsFor, goalsAgainst], index) =>
        team({ encounterId: asEncounterId(`e-${index}`), officialSlot: 1, goalsFor, goalsAgainst }),
      );
      const snapshot = standings(
        contributions,
        contributions.map((contribution, index) => [
          contribution,
          `2026-03-0${index + 1}T20:00:00.000Z`,
        ]),
      );

      expect(formOf(snapshot, "home-team")).toEqual(["loss", "draw", "win", "loss", "win"]);
      expect(rowOf(snapshot, "home-team")).toMatchObject({ played: 7 });
    });

    it("counts a two-leg aggregate_score encounter as one result", () => {
      const legs = [
        team({ officialSlot: 1, goalsFor: 1, goalsAgainst: 0, resolutionMode: "aggregate_score" }),
        team({ officialSlot: 2, goalsFor: 0, goalsAgainst: 2, resolutionMode: "aggregate_score" }),
      ];
      const earlier = team({
        encounterId: asEncounterId("e-0"),
        officialSlot: 1,
        goalsFor: 3,
        goalsAgainst: 0,
      });
      const snapshot = standings(
        [...legs, earlier],
        [
          [legs[0]!, "2026-03-01T20:00:00.000Z"],
          [legs[1]!, "2026-03-08T20:00:00.000Z"],
          [earlier, "2026-03-05T20:00:00.000Z"],
        ],
      );

      expect(formOf(snapshot, "home-team")).toEqual(["win", "loss"]);
    });

    it("leaves a match without a known time out of the form but not out of the points", () => {
      const timed = team({
        encounterId: asEncounterId("e-1"),
        officialSlot: 1,
        goalsFor: 0,
        goalsAgainst: 1,
      });
      const untimed = team({
        encounterId: asEncounterId("e-2"),
        officialSlot: 1,
        goalsFor: 2,
        goalsAgainst: 0,
      });
      const snapshot = standings([timed, untimed], [[timed, "2026-03-01T20:00:00.000Z"]]);

      expect(formOf(snapshot, "home-team")).toEqual(["loss"]);
      expect(rowOf(snapshot, "home-team")).toMatchObject({ played: 2, wins: 1, points: 3 });
    });

    it("orders equal times by encounter, then slot", () => {
      const sameTime = "2026-03-01T20:00:00.000Z";
      const contributions = [
        team({ encounterId: asEncounterId("e-b"), officialSlot: 1, goalsFor: 1, goalsAgainst: 0 }),
        team({ encounterId: asEncounterId("e-a"), officialSlot: 2, goalsFor: 1, goalsAgainst: 1 }),
        team({ encounterId: asEncounterId("e-a"), officialSlot: 1, goalsFor: 0, goalsAgainst: 1 }),
      ];
      const times = contributions.map((contribution) => [contribution, sameTime] as const);

      expect(formOf(standings(contributions, times), "home-team")).toEqual(["loss", "draw", "win"]);
      expect(
        formOf(standings([...contributions].reverse(), [...times].reverse()), "home-team"),
      ).toEqual(["loss", "draw", "win"]);
    });
  });
});

function standings(
  contributions: readonly TeamMatchContribution[],
  times: readonly (readonly [TeamMatchContribution, string])[],
) {
  return buildCompetitionStandings({
    competitionId: asCompetitionId("competition-1"),
    organizationId: asOrganizationId("organization-1"),
    contributions,
    pointsRules: {
      winPoints: 3,
      drawPoints: 1,
      lossPoints: 0,
      resolutionMode: "independent_matches",
    },
    occurredAtBySlot: new Map(
      times.map(([contribution, occurredAt]) => [
        officialSlotKey(contribution),
        new Date(occurredAt),
      ]),
    ),
    updatedAt: new Date("2026-08-13T12:00:00.000Z"),
  });
}

function rowOf(snapshot: ReturnType<typeof standings>, teamId: string) {
  return rowsOf(snapshot).find((row) => row.teamId === asTeamId(teamId));
}

function formOf(snapshot: ReturnType<typeof standings>, teamId: string) {
  return rowOf(snapshot, teamId)?.form;
}

function team(input: {
  readonly encounterId?: ReturnType<typeof asEncounterId>;
  readonly officialSlot: 1 | 2;
  readonly side?: TeamMatchContribution["side"];
  readonly teamId?: ReturnType<typeof asTeamId>;
  readonly externalClubId?: string;
  readonly goalsFor: number;
  readonly goalsAgainst: number;
  readonly resolutionMode?: TeamMatchContribution["resolutionMode"];
}): TeamMatchContribution {
  return {
    id: `home-${input.officialSlot}-${input.side ?? "home"}-${input.encounterId ?? "encounter-1"}`,
    officialResultId: "result-1",
    revision: 1,
    encounterId: input.encounterId ?? asEncounterId("encounter-1"),
    competitionId: asCompetitionId("competition-1"),
    organizationId: asOrganizationId("organization-1"),
    officialSlot: input.officialSlot,
    resolutionMode: input.resolutionMode ?? "independent_matches",
    teamId: input.teamId ?? asTeamId("home-team"),
    correlationStatus: "matched",
    side: input.side ?? "home",
    externalClubId: input.externalClubId ?? "club-1",
    goalsFor: input.goalsFor,
    goalsAgainst: input.goalsAgainst,
    platform: "playstation",
    gameEdition: "fc26",
    minutesPlayed: 90,
    goals: null,
    assists: null,
    shots: null,
    passAttempts: null,
    passesMade: null,
    tackleAttempts: null,
    tacklesMade: null,
    saves: null,
    yellowCards: null,
    redCards: null,
    isMvp: null,
    rating: null,
  };
}

function rowsOf(snapshot: CompetitionStandingSnapshot) {
  expect(snapshot.tables).toHaveLength(1);
  return snapshot.tables[0]?.rows ?? [];
}

const POINTS = {
  winPoints: 3,
  drawPoints: 1,
  lossPoints: 0,
  resolutionMode: "independent_matches",
} as const;

function played(
  encounterId: string,
  home: string,
  away: string,
  homeGoals: number,
  awayGoals: number,
): TeamMatchContribution[] {
  const id = asEncounterId(encounterId);
  return [
    {
      ...team({ encounterId: id, officialSlot: 1, goalsFor: homeGoals, goalsAgainst: awayGoals }),
      id: `${encounterId}-home`,
      teamId: asTeamId(home),
    },
    {
      ...team({
        encounterId: id,
        officialSlot: 1,
        side: "away",
        goalsFor: awayGoals,
        goalsAgainst: homeGoals,
      }),
      id: `${encounterId}-away`,
      teamId: asTeamId(away),
    },
  ];
}

function groupTable(input: {
  readonly groupId: string;
  readonly groupLabel: string;
  readonly teamIds: readonly string[];
  readonly encounterIds: readonly string[];
}): CompetitionStandingTableStructure {
  return {
    stageId: "plan-1:stage:1",
    stageKind: "groups",
    stageOrder: 1,
    groupId: input.groupId,
    groupLabel: input.groupLabel,
    teamIds: input.teamIds.map(asTeamId),
    encounterIds: input.encounterIds.map(asEncounterId),
    qualifyingSpots: 2,
  };
}

describe("buildCompetitionStandings by stage and group (#359)", () => {
  const structure: CompetitionStandingStructure = {
    tables: [
      groupTable({
        groupId: "group-1",
        groupLabel: "A",
        teamIds: ["A1", "A2", "A3", "A4"],
        encounterIds: ["group-a-1", "group-a-2"],
      }),
      groupTable({
        groupId: "group-2",
        groupLabel: "B",
        teamIds: ["B1", "B2", "B3", "B4"],
        encounterIds: ["group-b-1"],
      }),
    ],
  };

  function build(
    contributions: readonly TeamMatchContribution[],
    pointDeductions: readonly { teamId: ReturnType<typeof asTeamId>; points: number }[] = [],
  ) {
    return buildCompetitionStandings({
      competitionId: asCompetitionId("competition-1"),
      organizationId: asOrganizationId("organization-1"),
      contributions,
      pointsRules: POINTS,
      pointDeductions,
      structure,
      occurredAtBySlot: new Map(),
      updatedAt: new Date("2026-12-02T12:00:00.000Z"),
    });
  }

  it("returns one table per group and keeps knockout results out of every table", () => {
    const snapshot = build([
      ...played("group-a-1", "A1", "A2", 2, 0),
      ...played("group-a-2", "A3", "A4", 1, 1),
      ...played("group-b-1", "B1", "B2", 0, 1),
      // Quarter-final: feeds the bracket and Team statistics, never a group table.
      ...played("quarter-final-1", "A1", "B2", 5, 0),
    ]);

    expect(snapshot.formulaVersion).toBe("points-gd-gf-v2");
    expect(
      snapshot.tables.map((table) => ({
        groupLabel: table.groupLabel,
        teams: table.rows.map((row) => row.teamId),
      })),
    ).toEqual([
      { groupLabel: "A", teams: ["A1", "A3", "A4", "A2"] },
      { groupLabel: "B", teams: ["B2", "B1"] },
    ]);
    expect(snapshot.tables[0]?.rows[0]).toMatchObject({
      teamId: "A1",
      position: 1,
      played: 1,
      goalsFor: 2,
      goalsAgainst: 0,
      points: 3,
    });
    expect(snapshot.tables[1]?.rows[0]).toMatchObject({ teamId: "B2", position: 1, points: 3 });
  });

  it("subtracts a deduction in the sanctioned Team's own group, even below zero", () => {
    const snapshot = build(
      [...played("group-a-1", "A1", "A2", 2, 0), ...played("group-b-1", "B1", "B2", 0, 1)],
      [{ teamId: asTeamId("B2"), points: 5 }],
    );

    expect(snapshot.tables[0]?.rows.map((row) => row.points)).toEqual([3, 0]);
    expect(snapshot.tables[1]?.rows).toEqual([
      expect.objectContaining({ teamId: "B1", position: 1, points: 0 }),
      expect.objectContaining({ teamId: "B2", position: 2, points: -2, pointsDeducted: 5 }),
    ]);
  });

  it("lists a sanctioned group member that has not played in its own group", () => {
    const snapshot = build(played("group-a-1", "A1", "A2", 2, 0), [
      { teamId: asTeamId("B4"), points: 3 },
    ]);

    expect(snapshot.tables.map((table) => table.groupLabel)).toEqual(["A", "B"]);
    expect(snapshot.tables[1]?.rows).toEqual([
      expect.objectContaining({ teamId: "B4", played: 0, points: -3 }),
    ]);
  });

  it("has no table when only knockout results exist", () => {
    expect(build(played("quarter-final-1", "A1", "B2", 5, 0)).tables).toEqual([]);
  });

  it("keeps one competition-wide table when the competition has no fixture", () => {
    const snapshot = buildCompetitionStandings({
      competitionId: asCompetitionId("competition-1"),
      organizationId: asOrganizationId("organization-1"),
      contributions: played("encounter-1", "A1", "B2", 1, 0),
      pointsRules: POINTS,
      structure: null,
      occurredAtBySlot: new Map(),
      updatedAt: new Date("2026-12-02T12:00:00.000Z"),
    });

    expect(snapshot.tables).toEqual([
      expect.objectContaining({ stageId: null, groupId: null, groupLabel: null }),
    ]);
    expect(snapshot.tables[0]?.rows.map((row) => row.teamId)).toEqual(["A1", "B2"]);
  });
});
