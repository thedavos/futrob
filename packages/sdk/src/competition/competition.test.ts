import type {
  CompetitionDraftDto,
  CompetitionStandingSnapshotDto,
  CompetitionTeamManagementDetailResponse,
  FixturePlanDto,
  GetCurrentCompetitionFixtureResponse,
  RankingSnapshotDto,
} from "@futrob/api-contracts";
import { describe, expect, it } from "vite-plus/test";
import {
  bracketStages,
  competitionFixtureView,
  competitionRankingTeamIds,
  filterRankingRows,
  playoffCut,
  standingsAreEmpty,
  standingsTableKey,
  standingsTables,
  rankingBestPer90,
  rankingLeader,
  rankingNamesFromSnapshots,
  rankingNamesFromTeams,
  rankingPer90,
  rankingPlayerStandings,
  rankingPlayerName,
  rankingTeamIds,
  rulesStages,
  selectRankingSnapshot,
  showsResolution,
  standingsTableRows,
  standingsTeamNamesFromSnapshot,
  swissStandingsProgress,
  tiebreakCriteria,
} from "./index.ts";

const at = "2026-10-01T18:00:00.000Z";

function plan(stages: FixturePlanDto["stages"], format: FixturePlanDto["format"]): FixturePlanDto {
  return {
    id: "plan-1",
    revision: 1,
    status: "active",
    generationKey: "gen-1",
    organizationId: "org-1",
    competitionId: "comp-1",
    rulesVersion: 1,
    generationVersion: 1,
    format,
    timeZone: "Europe/Madrid",
    homeAndAway: false,
    seed: ["t1", "t2", "t3", "t4"],
    stages,
  };
}

const team = (teamId: string) => ({ kind: "team" as const, teamId });

const leaguePlayoffs: GetCurrentCompetitionFixtureResponse = {
  fixture: plan(
    [
      {
        id: "playoffs",
        kind: "playoffs",
        order: 2,
        rounds: [
          {
            id: "final",
            stageId: "playoffs",
            number: 2,
            scheduledStartAt: at,
            encounters: [
              {
                id: "e-final",
                stageId: "playoffs",
                roundId: "final",
                order: 1,
                home: { kind: "winner", encounterId: "e-semi-1" },
                away: { kind: "winner", encounterId: "e-missing" },
                scheduledStartAt: at,
                officialMatchCount: 1,
                series: null,
              },
            ],
          },
          {
            id: "semis",
            stageId: "playoffs",
            number: 1,
            scheduledStartAt: at,
            encounters: [
              {
                id: "e-semi-2",
                stageId: "playoffs",
                roundId: "semis",
                order: 2,
                home: { kind: "stage-rank", stageId: "league", rank: 2 },
                away: { kind: "stage-rank", stageId: "league", rank: 3 },
                scheduledStartAt: at,
                officialMatchCount: 2,
                series: null,
              },
              {
                id: "e-semi-1",
                stageId: "playoffs",
                roundId: "semis",
                order: 1,
                home: { kind: "stage-rank", stageId: "league", rank: 1 },
                away: { kind: "stage-rank", stageId: "league", rank: 4 },
                scheduledStartAt: at,
                officialMatchCount: 2,
                series: null,
              },
            ],
          },
        ],
      },
      {
        id: "league",
        kind: "league",
        order: 1,
        rounds: [
          {
            id: "md-1",
            stageId: "league",
            number: 1,
            scheduledStartAt: at,
            encounters: [
              {
                id: "e-1",
                stageId: "league",
                roundId: "md-1",
                order: 1,
                home: team("t1"),
                away: team("t-gone"),
                scheduledStartAt: at,
                officialMatchCount: 1,
                series: null,
                closedWithoutResult: true,
              },
              {
                id: "e-2",
                stageId: "league",
                roundId: "md-1",
                order: 2,
                groupId: "group-2",
                home: team("t2"),
                away: { kind: "bye" },
                scheduledStartAt: at,
                officialMatchCount: 1,
                series: null,
              },
            ],
          },
        ],
      },
    ],
    "league-playoffs",
  ),
  teams: [
    { teamId: "t1", name: "Rayo" },
    { teamId: "t2", name: "Norte" },
  ],
};

describe("competitionFixtureView", () => {
  it("is null until a fixture exists", () => {
    expect(competitionFixtureView({ fixture: null, teams: [] })).toBeNull();
  });

  it("orders stages, rounds and encounters and names rounds by stage kind", () => {
    const view = competitionFixtureView(leaguePlayoffs)!;
    expect(view.timeZone).toBe("Europe/Madrid");
    expect(view.stages.map((stage) => stage.kind)).toEqual(["league", "playoffs"]);
    expect(view.stages[0]!.rounds[0]!.name).toEqual({ kind: "matchday", number: 1 });
    expect(view.stages[1]!.rounds.map((round) => round.name.kind)).toEqual(["semifinal", "final"]);
    expect(view.stages[1]!.rounds[0]!.encounters.map((encounter) => encounter.id)).toEqual([
      "e-semi-1",
      "e-semi-2",
    ]);
  });

  it("resolves sides without showing ids and tells byes and closed encounters apart", () => {
    const view = competitionFixtureView(leaguePlayoffs)!;
    const [closed, bye] = view.stages[0]!.rounds[0]!.encounters;
    expect(closed!.kind).toBe("closed");
    expect(closed!.home).toEqual({
      kind: "team",
      teamId: "t1",
      name: "Rayo",
      withdrawn: false,
      tieBreak: null,
    });
    expect(closed!.away).toMatchObject({ kind: "team", name: null });
    expect(bye!.kind).toBe("bye");
    expect(bye!.group).toBe("B");

    const final = view.stages[1]!.rounds[1]!.encounters[0]!;
    expect(final.home).toEqual({
      kind: "winner",
      from: { round: { kind: "semifinal" }, order: 1 },
      pendingTie: null,
    });
    expect(final.away).toEqual({ kind: "winner", from: null, pendingTie: null });
    expect(view.stages[1]!.rounds[0]!.encounters[0]!.home).toEqual({
      kind: "stageRank",
      stage: "league",
      rank: 1,
      pendingTie: null,
    });
  });

  it("names the Teams of a pending tie and marks a Team the organizer chose (#357)", () => {
    const fixture = leaguePlayoffs.fixture!;
    const tied = {
      ...leaguePlayoffs,
      fixture: {
        ...fixture,
        stages: fixture.stages.map((stage) => ({
          ...stage,
          rounds: stage.rounds.map((round) => ({
            ...round,
            encounters: round.encounters.map((encounter) =>
              encounter.id === "e-semi-1"
                ? {
                    ...encounter,
                    home: {
                      kind: "team" as const,
                      teamId: "t1",
                      tieBreak: { candidateTeamIds: ["t1", "t2"] },
                    },
                    away: {
                      kind: "stage-rank" as const,
                      stageId: "league",
                      rank: 4,
                      pendingTie: { candidateTeamIds: ["t2", "t-gone"] },
                    },
                  }
                : encounter,
            ),
          })),
        })),
      },
    };
    const encounter = competitionFixtureView(tied)!.stages[1]!.rounds[0]!.encounters[0]!;
    expect(encounter.home).toMatchObject({
      kind: "team",
      teamId: "t1",
      tieBreak: [
        { teamId: "t1", name: "Rayo" },
        { teamId: "t2", name: "Norte" },
      ],
    });
    expect(encounter.away).toEqual({
      kind: "stageRank",
      stage: "league",
      rank: 4,
      pendingTie: [
        { teamId: "t2", name: "Norte" },
        { teamId: "t-gone", name: null },
      ],
    });
  });
});

describe("bracketStages", () => {
  it("keeps only knockout and playoff stages", () => {
    const view = competitionFixtureView(leaguePlayoffs)!;
    expect(bracketStages(view).map((stage) => stage.id)).toEqual(["playoffs"]);
  });

  it("is empty for a format without eliminations", () => {
    const league = competitionFixtureView({
      ...leaguePlayoffs,
      fixture: { ...leaguePlayoffs.fixture!, stages: [leaguePlayoffs.fixture!.stages[1]!] },
    })!;
    expect(bracketStages(league)).toEqual([]);
  });
});

function standings(
  overrides: Partial<CompetitionStandingSnapshotDto> = {},
): CompetitionStandingSnapshotDto {
  const row = (position: number, teamId: string) => ({
    position,
    teamId,
    played: 2,
    wins: 1,
    draws: 0,
    losses: 1,
    goalsFor: 3,
    goalsAgainst: 3,
    goalDifference: 0,
    points: 3,
    form: [],
  });
  return {
    competitionId: "comp-1",
    organizationId: "org-1",
    formulaVersion: "points-gd-gf-v1",
    tables: [],
    rows: [row(1, "t2"), row(2, "t1"), row(3, "t3")],
    sourceRevisionMax: 1,
    updatedAt: at,
    playoffSpots: null,
    swiss: null,
    ...overrides,
  };
}

describe("standings", () => {
  it("keeps the server order and names rows only from known teams", () => {
    const [table] = standingsTables(standings());
    const rows = standingsTableRows(table!, new Map([["t1", "Rayo"]]));
    expect(rows.map((row) => row.row.teamId)).toEqual(["t2", "t1", "t3"]);
    expect(rows.map((row) => row.teamName)).toEqual([null, "Rayo", null]);
    expect(standingsTableRows(table!, undefined).every((row) => row.teamName === null)).toBe(true);
  });

  it("marks the playoff cut only when teams sit on both sides of it", () => {
    const [two] = standingsTables(standings({ playoffSpots: 2 }));
    const [three] = standingsTables(standings({ playoffSpots: 3 }));
    expect(playoffCut(two!)).toBe(2);
    expect(playoffCut(three!)).toBeNull();
    const rows = standingsTableRows(two!, undefined);
    expect(rows.map((row) => row.lastAboveCut)).toEqual([false, true, false]);
  });

  it("returns one table per group, each with its own cut (#359)", () => {
    const base = standings();
    const group = (groupId: string, groupLabel: string, teamIds: readonly string[]) => ({
      stageId: "plan:stage:1",
      stageKind: "groups" as const,
      stageOrder: 1,
      groupId,
      groupLabel,
      qualifyingSpots: 1,
      rows: base.rows.filter((row) => teamIds.includes(row.teamId)),
    });
    const snapshot = standings({
      tables: [group("g1", "A", ["t2", "t1"]), group("g2", "B", ["t3"])],
    });

    const tables = standingsTables(snapshot);

    expect(tables.map((table) => [table.groupLabel, table.rows.length])).toEqual([
      ["A", 2],
      ["B", 1],
    ]);
    expect(tables.map(playoffCut)).toEqual([1, null]);
    expect(new Set(tables.map(standingsTableKey)).size).toBe(2);
    expect(standingsAreEmpty(snapshot)).toBe(false);
  });

  it("treats a snapshot without rows in any table as empty", () => {
    expect(standingsAreEmpty(null)).toBe(true);
    expect(standingsAreEmpty(standings({ rows: [] }))).toBe(true);
    expect(standingsTables(standings({ rows: [] }))).toEqual([]);
  });

  it("reads Swiss progress", () => {
    expect(swissStandingsProgress(null)).toBeNull();
    const swiss = { roundsTotal: 5, roundsCompleted: 2, currentRound: 3, isFinal: false };
    expect(swissStandingsProgress(swiss)).toEqual({ kind: "round", current: 3, total: 5 });
    expect(swissStandingsProgress({ ...swiss, currentRound: null })).toEqual({
      kind: "between",
      completed: 2,
      total: 5,
    });
    expect(swissStandingsProgress({ ...swiss, isFinal: true })).toEqual({ kind: "final" });
  });
});

function ranking(
  rows: RankingSnapshotDto["rows"],
  kind: RankingSnapshotDto["kind"] = "scorer",
): RankingSnapshotDto {
  return {
    competitionId: "comp-1",
    organizationId: "org-1",
    kind,
    formulaVersion: "player-ranking-v1",
    eligibility: { minimumMatches: 1, minimumTeamMinutesRatio: 0.5 },
    rows,
    sourceRevisionMax: 1,
    updatedAt: at,
  };
}

function roster(teamId: string, name: string, players: [string, string][]) {
  return {
    team: { id: teamId, name },
    members: players.map(([playerProfileId, displayName]) => ({
      membership: { playerProfileId },
      presentation: { displayName },
    })),
  } as unknown as CompetitionTeamManagementDetailResponse;
}

describe("rankings", () => {
  const rows = [
    { position: 1, playerProfileId: "p1", teamId: "t1", value: 4, matchesPlayed: 2, minutes: 180 },
    { position: 2, playerProfileId: "p2", teamId: null, value: 3, matchesPlayed: 2, minutes: 180 },
    { position: 3, playerProfileId: "p3", teamId: "t1", value: 1, matchesPlayed: 2, minutes: 180 },
  ];

  it("selects a kind and tells a missing projection apart", () => {
    const snapshot = ranking(rows);
    expect(selectRankingSnapshot({ rankings: [snapshot] }, "scorer")).toBe(snapshot);
    expect(selectRankingSnapshot({ rankings: [snapshot] }, "mvp")).toBeNull();
    expect(rankingTeamIds(snapshot)).toEqual(["t1"]);
    expect(rankingTeamIds(null)).toEqual([]);
  });

  it("names a row only from its own team's roster", () => {
    const names = rankingNamesFromTeams([
      roster("t1", "Rayo", [["p1", "Ana"]]),
      roster("t2", "Norte", [
        ["p2", "Bea"],
        ["p3", "Not this one"],
      ]),
    ]);
    expect(names.teams.get("t1")).toBe("Rayo");
    expect(rankingPlayerName(names, rows[0]!)).toBe("Ana");
    expect(rankingPlayerName(names, rows[1]!)).toBe("Bea");
    expect(rankingPlayerName(names, rows[2]!)).toBeUndefined();
  });

  it("measures the leader's margin over the next row", () => {
    expect(rankingLeader(ranking([]))).toBeNull();
    expect(rankingLeader(ranking(rows))).toEqual({ row: rows[0], lead: 1 });
    expect(rankingLeader(ranking([rows[0]!]))).toEqual({ row: rows[0], lead: null });
    const tied = [rows[0]!, { ...rows[1]!, value: 4 }];
    expect(rankingLeader(ranking(tied))?.lead).toBe(0);
  });

  it("lists every Team across kinds once", () => {
    const assister = ranking(
      [
        { ...rows[1]!, teamId: "t2" },
        { ...rows[0]!, playerProfileId: "p9", teamId: "t1" },
      ],
      "assister",
    );
    expect(competitionRankingTeamIds({ rankings: [ranking(rows), assister] })).toEqual([
      "t1",
      "t2",
    ]);
  });

  it("places one player in every kind, telling missing projections from not qualifying", () => {
    const response = {
      rankings: [ranking(rows), ranking([rows[2]!], "assister"), ranking([], "mvp")],
    };
    const standings = rankingPlayerStandings(response, "p1");
    expect(standings.map((standing) => standing.kind)).toEqual([
      "scorer",
      "assister",
      "rating",
      "mvp",
      "goalkeeper",
    ]);
    expect(standings[0]).toEqual({ kind: "scorer", status: "ranked", row: rows[0], total: 3 });
    expect(standings[1]).toEqual({ kind: "assister", status: "unranked", total: 1 });
    expect(standings[2]).toEqual({ kind: "rating", status: "not_computed" });
    expect(standings[3]).toEqual({ kind: "mvp", status: "unranked", total: 0 });
  });

  it("rates counts per 90 minutes but never an average rating", () => {
    expect(rankingPer90("scorer", { value: 3, minutes: 135 })).toBe(2);
    expect(rankingPer90("scorer", { value: 3, minutes: 0 })).toBeNull();
    expect(rankingPer90("rating", { value: 7.5, minutes: 90 })).toBeNull();
  });

  it("never rates goalkeeper saves over minutes that include outfield play", () => {
    // 6 saves in 90 minutes in goal plus 90 outfield: the DTO only carries the 180 total.
    expect(rankingPer90("goalkeeper", { value: 6, minutes: 180 })).toBeNull();
    expect(
      rankingBestPer90(ranking([{ ...rows[0]!, value: 6, minutes: 180 }], "goalkeeper")),
    ).toBeNull();
  });

  it("finds the best per-90 rate, which need not be the leader's", () => {
    const fast = { ...rows[2]!, value: 2, minutes: 45 };
    expect(rankingBestPer90(ranking([rows[0]!, fast]))).toEqual({ row: fast, rate: 4 });
    expect(rankingBestPer90(ranking(rows, "rating"))).toBeNull();
    expect(rankingBestPer90(ranking([]))).toBeNull();
  });

  it("filters rows by accent-insensitive player name and by Team", () => {
    const names = rankingNamesFromTeams([
      roster("t1", "Rayo", [
        ["p1", "Lucía Pérez"],
        ["p3", "Mateo Ruiz"],
      ]),
    ]);
    expect(filterRankingRows(rows, names, { query: " LUCIA ", teamId: null })).toEqual([rows[0]]);
    expect(filterRankingRows(rows, names, { query: "", teamId: "t1" })).toEqual([rows[0], rows[2]]);
    expect(filterRankingRows(rows, names, { query: "", teamId: null })).toEqual(rows);
    // An unnamed row never matches a name search.
    expect(filterRankingRows(rows, names, { query: "bea", teamId: null })).toEqual([]);
  });
});

describe("rules", () => {
  const draft = (
    format: CompetitionDraftDto["competition"]["format"],
    knockout: boolean,
  ): CompetitionDraftDto => {
    const stage = {
      officialMatchesPerEncounter: 2 as const,
      resolutionMode: "aggregate_score" as const,
      winPoints: 3,
      drawPoints: 1,
      lossPoints: 0,
      allowRescheduling: false,
      maxReschedulesPerTeam: null,
      minimumRescheduleNoticeHours: 24,
      rescheduleProposalExpiryHours: 12,
      rescheduleRequiresOpponentApproval: true,
      rescheduleRequiresOrganizerApproval: false,
    };
    return {
      competition: { format } as CompetitionDraftDto["competition"],
      rules: {
        version: 1,
        regularStage: stage,
        knockoutStage: knockout ? { ...stage, officialMatchesPerEncounter: 1 } : null,
        awayGoalsEnabled: false,
        maxRosterSize: null,
        rankingEligibility: null,
        createdAt: at,
      },
    };
  };

  it("lists the defined stages with the format's stage names", () => {
    expect(rulesStages(draft("league-playoffs", true)).map((stage) => stage.label)).toEqual([
      "league",
      "playoffs",
    ]);
    expect(rulesStages(draft("groups-knockout", false)).map((stage) => stage.label)).toEqual([
      "groups",
    ]);
  });

  it("shows a resolution only for two-match ties and adds Buchholz for Swiss", () => {
    const [regular, knockout] = rulesStages(draft("league-playoffs", true));
    expect(showsResolution(regular!.rules)).toBe(true);
    expect(showsResolution(knockout!.rules)).toBe(false);
    expect(tiebreakCriteria("swiss")).toContain("buchholz");
    expect(tiebreakCriteria("league")).not.toContain("buchholz");
  });

  it("extracts server-enriched standings & ranking names while preserving null restricted rows (#406)", () => {
    const standingsSnapshot: CompetitionStandingSnapshotDto = {
      competitionId: "comp-1",
      organizationId: "org-1",
      formulaVersion: "points-gd-gf-v1",
      rows: [
        {
          position: 1,
          teamId: "t1",
          teamName: "Cuervos FC",
          played: 1,
          wins: 1,
          draws: 0,
          losses: 0,
          goalsFor: 2,
          goalsAgainst: 0,
          goalDifference: 2,
          points: 3,
          form: ["win"],
        },
      ],
      tables: [],
      sourceRevisionMax: 1,
      updatedAt: at,
      playoffSpots: null,
      swiss: null,
    };
    expect(standingsTeamNamesFromSnapshot(standingsSnapshot)?.get("t1")).toBe("Cuervos FC");

    const rankingSnapshot: RankingSnapshotDto = {
      competitionId: "comp-1",
      organizationId: "org-1",
      kind: "scorer",
      formulaVersion: "player-ranking-v1",
      namesRestricted: "some",
      rows: [
        {
          position: 1,
          playerProfileId: "p1",
          teamId: "t1",
          teamName: "Cuervos FC",
          playerDisplayName: "Ana10",
          value: 4,
          matchesPlayed: 2,
          minutes: 180,
        },
        {
          position: 2,
          playerProfileId: "p2",
          teamId: "t2",
          teamName: null,
          playerDisplayName: null,
          value: 3,
          matchesPlayed: 2,
          minutes: 180,
        },
      ],
      eligibility: { minimumMatches: 0, minimumTeamMinutesRatio: 0 },
      sourceRevisionMax: 1,
      updatedAt: at,
    };
    const result = rankingNamesFromSnapshots({ rankings: [rankingSnapshot] });
    expect(result?.restricted).toBe("some");
    expect(result?.names.teams.get("t1")).toBe("Cuervos FC");
    expect(result?.names.teams.has("t2")).toBe(false);
    expect(result?.names.playersByTeam.get("t1")?.get("p1")).toBe("Ana10");
    expect(result?.names.playersByTeam.has("t2")).toBe(false);
  });
});
