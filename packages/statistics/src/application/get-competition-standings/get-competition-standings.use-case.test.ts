import { describe, expect, it } from "vite-plus/test";
import {
  asActorId,
  asCompetitionId,
  asOrganizationId,
  asTeamId,
  type AuthorizationPort,
} from "@futrob/shared-kernel";
import type {
  CompetitionStandingRow,
  CompetitionStandingSnapshot,
  CompetitionStandingSnapshotRepository,
  CompetitionStandingStructure,
  CompetitionStandingTable,
  RankingKind,
  RankingSnapshot,
  RankingSnapshotRepository,
  CompetitionSwissStandingContext,
  TeamCompetitionStats,
  TeamCompetitionStatsRepository,
} from "../../index.ts";
import { StatisticsAuthorizationForbidden } from "../../domain/errors/statistics.errors.ts";
import { STATISTICS_PERMISSION } from "../../domain/policies/statistics-permissions.ts";
import { GetCompetitionStandingsUseCase } from "./get-competition-standings.use-case.ts";
import { GetCompetitionTeamStatisticsUseCase } from "../get-competition-team-statistics/get-competition-team-statistics.use-case.ts";
import { GetCompetitionRankingsUseCase } from "../get-competition-rankings/get-competition-rankings.use-case.ts";

describe("competition statistics read use cases", () => {
  it("denies standings when the actor lacks STATISTICS_PERMISSION.read", async () => {
    const standings = new StandingRepo([
      snapshot({
        rows: [
          {
            position: 1,
            teamId: asTeamId("home-team"),
            played: 1,
            wins: 1,
            draws: 0,
            losses: 0,
            goalsFor: 1,
            goalsAgainst: 0,
            goalDifference: 1,
            points: 3,
            form: ["win"],
          },
        ],
      }),
    ]);
    const useCase = new GetCompetitionStandingsUseCase({
      standings,
      structure: structureReader(null),
      clock,
      swissStandings: { find: async () => null },
      authorization: denyAll,
    });

    await expect(
      useCase.execute({
        actorId: asActorId("actor-1"),
        organizationId: asOrganizationId("organization-1"),
        competitionId: asCompetitionId("competition-1"),
      }),
    ).rejects.toBeInstanceOf(StatisticsAuthorizationForbidden);
  });

  it("returns the standing tables with their qualifying spots when the actor has read", async () => {
    const expected = snapshot({
      rows: [
        {
          position: 1,
          teamId: asTeamId("home-team"),
          played: 1,
          wins: 1,
          draws: 0,
          losses: 0,
          goalsFor: 1,
          goalsAgainst: 0,
          goalDifference: 1,
          points: 3,
          form: ["win"],
        },
      ],
    });
    const reader = structureReader(LEAGUE);
    const useCase = new GetCompetitionStandingsUseCase({
      standings: new StandingRepo([expected]),
      structure: reader,
      clock,
      swissStandings: { find: async () => null },
      authorization: allowRead,
    });

    await expect(
      useCase.execute({
        actorId: asActorId("actor-1"),
        organizationId: asOrganizationId("organization-1"),
        competitionId: asCompetitionId("competition-1"),
      }),
    ).resolves.toEqual({
      competitionId: expected.competitionId,
      organizationId: expected.organizationId,
      formulaVersion: "points-gd-gf-v2",
      tables: [{ ...expected.tables[0], qualifyingSpots: 4 }],
      sourceRevisionMax: 1,
      updatedAt: expected.updatedAt,
      swiss: null,
    });
    expect(reader.queries).toEqual([["organization-1", "competition-1"]]);
  });

  it("returns no standings before a snapshot exists", async () => {
    const useCase = new GetCompetitionStandingsUseCase({
      standings: new StandingRepo([]),
      structure: structureReader(LEAGUE),
      clock,
      swissStandings: { find: async () => null },
      authorization: allowRead,
    });

    await expect(
      useCase.execute({
        actorId: asActorId("actor-1"),
        organizationId: asOrganizationId("organization-1"),
        competitionId: asCompetitionId("competition-1"),
      }),
    ).resolves.toBeNull();
  });

  it("denies team statistics when the actor lacks read", async () => {
    const useCase = new GetCompetitionTeamStatisticsUseCase({
      teamCompetitionStats: new TeamStatsRepo([]),
      authorization: denyAll,
    });

    await expect(
      useCase.execute({
        actorId: asActorId("actor-1"),
        organizationId: asOrganizationId("organization-1"),
        competitionId: asCompetitionId("competition-1"),
      }),
    ).rejects.toBeInstanceOf(StatisticsAuthorizationForbidden);
  });

  it("returns team competition stats when the actor has read", async () => {
    const stats: TeamCompetitionStats = {
      teamId: asTeamId("home-team"),
      competitionId: asCompetitionId("competition-1"),
      organizationId: asOrganizationId("organization-1"),
      matchesPlayed: 1,
      minutes: 90,
      totals: {
        goals: 1,
        assists: 0,
        shots: 0,
        passAttempts: 0,
        passesMade: 0,
        tackleAttempts: 0,
        tacklesMade: 0,
        saves: 0,
        yellowCards: 0,
        redCards: 0,
        mvpAwards: 0,
        rating: 0,
      },
      averages: {
        goals: 1,
        assists: 0,
        shots: 0,
        passAttempts: 0,
        passesMade: 0,
        tackleAttempts: 0,
        tacklesMade: 0,
        saves: 0,
        yellowCards: 0,
        redCards: 0,
        mvpAwards: 0,
        rating: 0,
      },
      per90: {
        goals: 1,
        assists: 0,
        shots: 0,
        passAttempts: 0,
        passesMade: 0,
        tackleAttempts: 0,
        tacklesMade: 0,
        saves: 0,
        yellowCards: 0,
        redCards: 0,
        mvpAwards: 0,
        rating: 0,
      },
      partial: {
        minutes: false,
        goals: false,
        assists: false,
        shots: false,
        passAttempts: false,
        passesMade: false,
        tackleAttempts: false,
        tacklesMade: false,
        saves: false,
        yellowCards: false,
        redCards: false,
        mvpAwards: false,
        rating: false,
      },
      sourceRevisionMax: 1,
      updatedAt: new Date("2026-08-11T07:00:00.000Z"),
    };
    const useCase = new GetCompetitionTeamStatisticsUseCase({
      teamCompetitionStats: new TeamStatsRepo([stats]),
      authorization: allowRead,
    });

    await expect(
      useCase.execute({
        actorId: asActorId("actor-1"),
        organizationId: asOrganizationId("organization-1"),
        competitionId: asCompetitionId("competition-1"),
      }),
    ).resolves.toEqual([stats]);
  });

  it("denies rankings when the actor lacks STATISTICS_PERMISSION.read", async () => {
    const useCase = new GetCompetitionRankingsUseCase({
      rankings: new RankingRepo([]),
      authorization: denyAll,
    });

    await expect(
      useCase.execute({
        actorId: asActorId("actor-1"),
        organizationId: asOrganizationId("organization-1"),
        competitionId: asCompetitionId("competition-1"),
      }),
    ).rejects.toBeInstanceOf(StatisticsAuthorizationForbidden);
  });

  it("returns ranking snapshots when the actor has read", async () => {
    const expected = rankingSnapshot({
      kind: "scorer",
      rows: [
        {
          position: 1,
          playerProfileId: "profile-1",
          teamId: asTeamId("home-team"),
          value: 7,
          matchesPlayed: 3,
          minutes: 270,
        },
      ],
    });
    const useCase = new GetCompetitionRankingsUseCase({
      rankings: new RankingRepo([expected]),
      authorization: allowRead,
    });

    await expect(
      useCase.execute({
        actorId: asActorId("actor-1"),
        organizationId: asOrganizationId("organization-1"),
        competitionId: asCompetitionId("competition-1"),
      }),
    ).resolves.toEqual([expected]);
  });

  it("filters rankings by kind when requested", async () => {
    const scorer = rankingSnapshot({ kind: "scorer", rows: [] });
    const mvp = rankingSnapshot({ kind: "mvp", rows: [] });
    const useCase = new GetCompetitionRankingsUseCase({
      rankings: new RankingRepo([scorer, mvp]),
      authorization: allowRead,
    });

    await expect(
      useCase.execute({
        actorId: asActorId("actor-1"),
        organizationId: asOrganizationId("organization-1"),
        competitionId: asCompetitionId("competition-1"),
        kind: "mvp",
      }),
    ).resolves.toEqual([mvp]);
  });
});

class StandingRepo implements CompetitionStandingSnapshotRepository {
  constructor(private readonly rows: CompetitionStandingSnapshot[]) {}

  async upsert(): Promise<void> {
    throw new Error("not used");
  }

  async findByCompetition(
    competitionId: CompetitionStandingSnapshot["competitionId"],
    organizationId: CompetitionStandingSnapshot["organizationId"],
  ): Promise<CompetitionStandingSnapshot | null> {
    return (
      this.rows.find(
        (row) => row.competitionId === competitionId && row.organizationId === organizationId,
      ) ?? null
    );
  }

  async deleteByCompetition(): Promise<void> {
    throw new Error("not used");
  }
}

class TeamStatsRepo implements TeamCompetitionStatsRepository {
  constructor(private readonly rows: TeamCompetitionStats[]) {}

  async upsert(): Promise<void> {
    throw new Error("not used");
  }

  async findByTeamAndCompetition(): Promise<TeamCompetitionStats | null> {
    throw new Error("not used");
  }

  async deleteByTeamAndCompetition(): Promise<void> {
    throw new Error("not used");
  }

  async listByCompetition(
    competitionId: TeamCompetitionStats["competitionId"],
    organizationId: TeamCompetitionStats["organizationId"],
  ): Promise<TeamCompetitionStats[]> {
    return this.rows.filter(
      (row) => row.competitionId === competitionId && row.organizationId === organizationId,
    );
  }

  async deleteByCompetition(): Promise<void> {
    throw new Error("not used");
  }
}

class RankingRepo implements RankingSnapshotRepository {
  constructor(private readonly rows: RankingSnapshot[]) {}

  async replaceForCompetition(): Promise<void> {
    throw new Error("not used");
  }

  async listByCompetition(
    competitionId: RankingSnapshot["competitionId"],
    organizationId: RankingSnapshot["organizationId"],
  ): Promise<RankingSnapshot[]> {
    return this.rows.filter(
      (row) => row.competitionId === competitionId && row.organizationId === organizationId,
    );
  }

  async findByCompetitionAndKind(
    competitionId: RankingSnapshot["competitionId"],
    organizationId: RankingSnapshot["organizationId"],
    kind: RankingKind,
  ): Promise<RankingSnapshot | null> {
    return (
      this.rows.find(
        (row) =>
          row.competitionId === competitionId &&
          row.organizationId === organizationId &&
          row.kind === kind,
      ) ?? null
    );
  }

  async deleteByCompetition(): Promise<void> {
    throw new Error("not used");
  }
}

describe("competition standings of a Swiss fixture", () => {
  it("applies the Swiss table on read and leaves the stored snapshot alone", async () => {
    const stored = snapshot({
      stage: { stageKind: "swiss" },
      rows: [
        {
          position: 1,
          teamId: asTeamId("team-1"),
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
    });
    const useCase = new GetCompetitionStandingsUseCase({
      standings: new StandingRepo([stored]),
      structure: structureReader(null),
      clock,
      swissStandings: {
        find: async () => ({
          seed: [asTeamId("team-1"), asTeamId("team-2")],
          opponentsByTeam: new Map(),
          byesByTeam: new Map([[asTeamId("team-2"), 1]]),
          withdrawnTeamIds: [],
          pointsPerBye: 3,
          roundsTotal: 2,
          roundsCompleted: 1,
          currentRound: 2,
          isFinal: false,
        }),
      },
      authorization: allowAll,
    });

    const applied = await useCase.execute({
      actorId: asActorId("actor"),
      organizationId: stored.organizationId,
      competitionId: stored.competitionId,
    });

    expect(applied?.formulaVersion).toBe("swiss-points-buchholz-gd-gf-v1");
    expect(applied?.swiss?.currentRound).toBe(2);
    expect(
      applied?.tables[0]?.rows.map((row) => [
        row.teamId,
        row.points,
        row.played,
        row.swiss?.buchholz,
      ]),
    ).toEqual([
      ["team-2", 3, 0, 3],
      ["team-1", 3, 1, 0],
    ]);
    expect(stored.formulaVersion).toBe("points-gd-gf-v2");
  });

  it("lists the rested Team when round 1 settled with a bye and closures only (#359)", async () => {
    const useCase = new GetCompetitionStandingsUseCase({
      standings: new StandingRepo([]),
      structure: structureReader({
        tables: [
          {
            stageId: "plan-1:stage:1",
            stageKind: "swiss",
            stageOrder: 1,
            groupId: null,
            groupLabel: null,
            teamIds: ["A", "B", "C", "D", "E"].map(asTeamId),
            encounterIds: [],
            qualifyingSpots: null,
          },
        ],
      }),
      swissStandings: {
        find: async () => swissContext({ byesByTeam: new Map([[asTeamId("E"), 1]]) }),
      },
      authorization: allowAll,
      clock,
    });

    const applied = await useCase.execute({
      actorId: asActorId("actor"),
      organizationId: asOrganizationId("organization-1"),
      competitionId: asCompetitionId("competition-1"),
    });

    expect(applied).toMatchObject({
      formulaVersion: "swiss-points-buchholz-gd-gf-v1",
      sourceRevisionMax: 0,
      updatedAt: clock.now(),
      swiss: { roundsCompleted: 1, currentRound: 2 },
    });
    expect(applied?.tables).toHaveLength(1);
    expect(applied?.tables[0]).toMatchObject({ stageKind: "swiss", qualifyingSpots: null });
    expect(applied?.tables[0]?.rows[0]).toMatchObject({
      teamId: "E",
      position: 1,
      played: 0,
      points: 3,
      swiss: { byes: 1 },
    });
  });

  it("has no Swiss table before any official result or credited bye", async () => {
    const useCase = new GetCompetitionStandingsUseCase({
      standings: new StandingRepo([]),
      structure: structureReader(null),
      swissStandings: { find: async () => swissContext({}) },
      authorization: allowAll,
      clock,
    });

    await expect(
      useCase.execute({
        actorId: asActorId("actor"),
        organizationId: asOrganizationId("organization-1"),
        competitionId: asCompetitionId("competition-1"),
      }),
    ).resolves.toBeNull();
  });
});

describe("competition standings by group (#359)", () => {
  it("returns each group's table with its own qualifying spots", async () => {
    const group = (groupId: string, groupLabel: string, teamId: string) => ({
      stageId: "plan-1:stage:1",
      stageKind: "groups" as const,
      stageOrder: 1,
      groupId,
      groupLabel,
      rows: [
        {
          position: 1,
          teamId: asTeamId(teamId),
          played: 1,
          wins: 1,
          draws: 0,
          losses: 0,
          goalsFor: 1,
          goalsAgainst: 0,
          goalDifference: 1,
          points: 3,
          form: ["win" as const],
        },
      ],
    });
    const stored: CompetitionStandingSnapshot = {
      ...snapshot({ rows: [] }),
      tables: [group("group-1", "A", "A1"), group("group-2", "B", "B1")],
    };
    const useCase = new GetCompetitionStandingsUseCase({
      standings: new StandingRepo([stored]),
      structure: structureReader({
        tables: stored.tables.map((table) => ({
          stageId: "plan-1:stage:1",
          stageKind: "groups",
          stageOrder: 1,
          groupId: table.groupId,
          groupLabel: table.groupLabel,
          teamIds: [],
          encounterIds: [],
          qualifyingSpots: 2,
        })),
      }),
      swissStandings: { find: async () => null },
      authorization: allowRead,
      clock,
    });

    const read = await useCase.execute({
      actorId: asActorId("actor"),
      organizationId: stored.organizationId,
      competitionId: stored.competitionId,
    });

    expect(
      read?.tables.map((table) => [table.groupLabel, table.qualifyingSpots, table.rows[0]?.teamId]),
    ).toEqual([
      ["A", 2, "A1"],
      ["B", 2, "B1"],
    ]);
  });

  it("keeps the cut of a stage-less table only when the fixture has a single table", async () => {
    const stored = snapshot({ rows: [], stage: { stageId: null, stageKind: null, stageOrder: 0 } });
    const stage = (groupId: string | null) => ({
      stageId: "plan-1:stage:1",
      stageKind: groupId ? ("groups" as const) : ("league" as const),
      stageOrder: 1,
      groupId,
      groupLabel: groupId,
      teamIds: [],
      encounterIds: [],
      qualifyingSpots: 4,
    });
    const read = (tables: ReturnType<typeof stage>[]) =>
      new GetCompetitionStandingsUseCase({
        standings: new StandingRepo([stored]),
        structure: structureReader({ tables }),
        swissStandings: { find: async () => null },
        authorization: allowRead,
        clock,
      }).execute({
        actorId: asActorId("actor"),
        organizationId: stored.organizationId,
        competitionId: stored.competitionId,
      });

    expect((await read([stage(null)]))?.tables[0]?.qualifyingSpots).toBe(4);
    expect((await read([stage("A"), stage("B")]))?.tables[0]?.qualifyingSpots).toBeNull();
  });
});

function swissContext(
  overrides: Partial<CompetitionSwissStandingContext>,
): CompetitionSwissStandingContext {
  return {
    seed: ["A", "B", "C", "D", "E"].map(asTeamId),
    opponentsByTeam: new Map(),
    byesByTeam: new Map(),
    withdrawnTeamIds: [],
    pointsPerBye: 3,
    roundsTotal: 3,
    roundsCompleted: 1,
    currentRound: 2,
    isFinal: false,
    ...overrides,
  };
}

const clock = { now: () => new Date("2026-12-02T12:00:00.000Z") };

const LEAGUE: CompetitionStandingStructure = {
  tables: [
    {
      stageId: "plan-1:stage:1",
      stageKind: "league",
      stageOrder: 1,
      groupId: null,
      groupLabel: null,
      teamIds: [asTeamId("home-team")],
      encounterIds: [],
      qualifyingSpots: 4,
    },
  ],
};

function structureReader(structure: CompetitionStandingStructure | null) {
  const queries: [string, string][] = [];
  return {
    queries,
    async find(organizationId: string, competitionId: string) {
      queries.push([organizationId, competitionId]);
      return structure;
    },
  };
}

const allowAll: AuthorizationPort = {
  decide: async (request) => ({ ...request, allowed: true, reason: "allowed" }),
  getEffectiveAccess: async (input) => ({ ...input, roles: [], permissions: [] }),
};

const denyAll: AuthorizationPort = {
  async decide(request) {
    return {
      allowed: false,
      permission: request.permission,
      scope: request.scope,
      reason: "denied",
    };
  },
  async getEffectiveAccess() {
    throw new Error("not used");
  },
};

const allowRead: AuthorizationPort = {
  async decide(request) {
    return {
      allowed: request.permission === STATISTICS_PERMISSION.read,
      permission: request.permission,
      scope: request.scope,
      reason: request.permission === STATISTICS_PERMISSION.read ? "allowed" : "denied",
    };
  },
  async getEffectiveAccess() {
    throw new Error("not used");
  },
};

function snapshot(
  input: Partial<CompetitionStandingSnapshot> & {
    readonly rows: CompetitionStandingRow[];
    readonly stage?: Partial<CompetitionStandingTable>;
  },
): CompetitionStandingSnapshot {
  return {
    competitionId: asCompetitionId("competition-1"),
    organizationId: asOrganizationId("organization-1"),
    formulaVersion: "points-gd-gf-v2",
    tables: [
      {
        stageId: "plan-1:stage:1",
        stageKind: "league",
        stageOrder: 1,
        groupId: null,
        groupLabel: null,
        ...input.stage,
        rows: input.rows,
      },
    ],
    sourceRevisionMax: input.sourceRevisionMax ?? 1,
    updatedAt: input.updatedAt ?? new Date("2026-08-11T07:00:00.000Z"),
  };
}

function rankingSnapshot(
  input: Partial<RankingSnapshot> & {
    readonly kind: RankingKind;
    readonly rows: RankingSnapshot["rows"];
  },
): RankingSnapshot {
  return {
    competitionId: asCompetitionId("competition-1"),
    organizationId: asOrganizationId("organization-1"),
    kind: input.kind,
    formulaVersion: "player-ranking-v1",
    eligibility: input.eligibility ?? {
      minimumMatches: 3,
      minimumTeamMinutesRatio: 0.6,
    },
    rows: input.rows,
    sourceRevisionMax: input.sourceRevisionMax ?? 1,
    updatedAt: input.updatedAt ?? new Date("2026-08-11T07:00:00.000Z"),
  };
}
