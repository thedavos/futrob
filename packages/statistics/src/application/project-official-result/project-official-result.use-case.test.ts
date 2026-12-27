import { describe, expect, it } from "vite-plus/test";
import {
  asActorId,
  asCompetitionId,
  asEncounterId,
  asOrganizationId,
  asTeamId,
  type EventPublisherPort,
  type TransactionPort,
} from "@futrob/shared-kernel";
import {
  asEncounterStageId,
  type EncounterScheduleSnapshot,
  type OfficialResult,
  type OfficialResultReaderPort,
  type ProviderOfficialResultSlot,
} from "@futrob/results";
import type {
  CompetitionMatchPointsRules,
  CompetitionMatchRulesReaderPort,
  CompetitionPointDeduction,
  CompetitionPointDeductionReaderPort,
  CompetitionStandingSnapshot,
  CompetitionStandingSnapshotRepository,
  CompetitionStandingStructure,
  CompetitionStandingStructureReaderPort,
  MatchedPlayerContributionPageQuery,
  MatchedPlayerContributionQuery,
  PlayerCompetitionStats,
  PlayerCompetitionStatsRepository,
  PlayerIdentityResolution,
  PlayerIdentityQuery,
  PlayerIdentityResolverPort,
  PlayerMatchContribution,
  PlayerMatchContributionRepository,
  PlayerPersonalStats,
  PlayerPersonalStatsRepository,
  StandingResolutionMode,
  TeamCompetitionStats,
  TeamCompetitionStatsRepository,
  TeamMatchContribution,
  TeamMatchContributionRepository,
  RankingKind,
  RankingSnapshot,
  RankingSnapshotRepository as RankingSnapshotRepositoryPort,
} from "../../index.ts";
import { ProjectOfficialResultUseCase } from "./project-official-result.use-case.ts";
import { RebuildCompetitionRankingsUseCase } from "../rebuild-competition-rankings/rebuild-competition-rankings.use-case.ts";
import {
  RebuildCompetitionStatisticsUseCase,
  type RebuildCompetitionStatisticsDependencies,
} from "../rebuild-competition-statistics/rebuild-competition-statistics.use-case.ts";

class ContributionRepository implements PlayerMatchContributionRepository {
  readonly rows = new Map<string, PlayerMatchContribution>();

  async saveMany(contributions: readonly PlayerMatchContribution[]): Promise<void> {
    for (const contribution of contributions) {
      this.rows.set(
        [
          contribution.officialResultId,
          contribution.revision,
          contribution.officialSlot,
          contribution.externalPlayerId,
        ].join(":"),
        contribution,
      );
    }
  }

  async deleteByOfficialResultRevision(input: {
    readonly officialResultId: string;
    readonly revision: number | "all";
  }): Promise<void> {
    this.deleteMatching(
      (row) =>
        row.officialResultId === input.officialResultId &&
        (input.revision === "all" || row.revision === input.revision),
    );
  }

  async deleteByEncounterRevision(input: {
    readonly encounterId: PlayerMatchContribution["encounterId"];
    readonly revision: number | "all";
  }): Promise<void> {
    this.deleteMatching(
      (row) =>
        row.encounterId === input.encounterId &&
        (input.revision === "all" || row.revision === input.revision),
    );
  }

  async deleteByCompetition(
    competitionId: PlayerMatchContribution["competitionId"],
  ): Promise<void> {
    this.deleteMatching((row) => row.competitionId === competitionId);
  }

  async listByPlayerProfile(playerProfileId: string): Promise<PlayerMatchContribution[]> {
    return [...this.rows.values()].filter((row) => row.playerProfileId === playerProfileId);
  }

  async listByPlayerProfiles(playerProfileIds: readonly string[]) {
    return [...this.rows.values()].filter(
      (row) => row.playerProfileId !== null && playerProfileIds.includes(row.playerProfileId),
    );
  }

  async listByOfficialResult(officialResultId: string): Promise<PlayerMatchContribution[]> {
    return [...this.rows.values()].filter((row) => row.officialResultId === officialResultId);
  }

  async listByEncounter(
    encounterId: PlayerMatchContribution["encounterId"],
  ): Promise<PlayerMatchContribution[]> {
    return [...this.rows.values()].filter((row) => row.encounterId === encounterId);
  }

  async listByCompetition(
    competitionId: PlayerMatchContribution["competitionId"],
    organizationId?: PlayerMatchContribution["organizationId"],
  ): Promise<PlayerMatchContribution[]> {
    return [...this.rows.values()].filter(
      (row) =>
        row.competitionId === competitionId &&
        (organizationId === undefined || row.organizationId === organizationId),
    );
  }

  async listMatched(input: MatchedPlayerContributionQuery): Promise<PlayerMatchContribution[]> {
    return [...this.rows.values()].filter(
      (row) =>
        row.correlationStatus === "matched" &&
        row.playerProfileId === input.playerProfileId &&
        (input.competitionId === undefined || row.competitionId === input.competitionId) &&
        (input.teamId === undefined || row.teamId === input.teamId) &&
        (input.gameEdition === undefined || row.gameEdition === input.gameEdition) &&
        (input.platform === undefined || row.platform === input.platform) &&
        (input.position === undefined || row.position === input.position),
    );
  }

  async listMatchedPage(input: MatchedPlayerContributionPageQuery): Promise<{
    readonly items: PlayerMatchContribution[];
    readonly nextCursor: string | null;
  }> {
    const matched = (await this.listMatched(input))
      .filter((row) => input.cursor === undefined || row.id > input.cursor)
      .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0));
    const items = matched.slice(0, input.limit);
    return {
      items,
      nextCursor: items.length === input.limit ? (items.at(-1)?.id ?? null) : null,
    };
  }

  private deleteMatching(predicate: (row: PlayerMatchContribution) => boolean): void {
    for (const [key, row] of this.rows) {
      if (predicate(row)) this.rows.delete(key);
    }
  }
}

class CompetitionStatsRepository implements PlayerCompetitionStatsRepository {
  readonly rows = new Map<string, PlayerCompetitionStats>();

  async upsert(stats: PlayerCompetitionStats): Promise<void> {
    this.rows.set(`${stats.playerProfileId}:${stats.competitionId}`, stats);
  }

  async findByPlayerAndCompetition(
    playerProfileId: string,
    competitionId: PlayerCompetitionStats["competitionId"],
  ): Promise<PlayerCompetitionStats | null> {
    return this.rows.get(`${playerProfileId}:${competitionId}`) ?? null;
  }

  async listByPlayer(playerProfileId: string): Promise<PlayerCompetitionStats[]> {
    return [...this.rows.values()].filter((row) => row.playerProfileId === playerProfileId);
  }

  async deleteByPlayerAndCompetition(
    playerProfileId: string,
    competitionId: PlayerCompetitionStats["competitionId"],
  ): Promise<void> {
    this.rows.delete(`${playerProfileId}:${competitionId}`);
  }

  async upsertMany(stats: readonly PlayerCompetitionStats[]): Promise<void> {
    for (const row of stats) await this.upsert(row);
  }

  async deleteByPlayersAndCompetition(
    playerProfileIds: readonly string[],
    competitionId: PlayerCompetitionStats["competitionId"],
  ): Promise<void> {
    for (const playerProfileId of playerProfileIds) {
      await this.deleteByPlayerAndCompetition(playerProfileId, competitionId);
    }
  }

  async deleteByCompetition(competitionId: PlayerCompetitionStats["competitionId"]): Promise<void> {
    for (const [key, row] of this.rows) {
      if (row.competitionId === competitionId) this.rows.delete(key);
    }
  }
}

class PersonalStatsRepository implements PlayerPersonalStatsRepository {
  readonly rows = new Map<string, PlayerPersonalStats>();

  async upsert(stats: PlayerPersonalStats): Promise<void> {
    this.rows.set(stats.playerProfileId, stats);
  }

  async findByPlayerProfile(playerProfileId: string): Promise<PlayerPersonalStats | null> {
    return this.rows.get(playerProfileId) ?? null;
  }

  async deleteByPlayerProfile(playerProfileId: string): Promise<void> {
    this.rows.delete(playerProfileId);
  }

  async upsertMany(stats: readonly PlayerPersonalStats[]): Promise<void> {
    for (const row of stats) this.rows.set(row.playerProfileId, row);
  }

  async deleteByPlayerProfiles(playerProfileIds: readonly string[]): Promise<void> {
    for (const playerProfileId of playerProfileIds) this.rows.delete(playerProfileId);
  }
}

class TeamContributionRepository implements TeamMatchContributionRepository {
  readonly rows = new Map<string, TeamMatchContribution>();

  async saveMany(contributions: readonly TeamMatchContribution[]): Promise<void> {
    for (const contribution of contributions) {
      this.rows.set(contribution.id, contribution);
    }
  }

  async deleteByEncounterRevision(input: {
    readonly encounterId: TeamMatchContribution["encounterId"];
    readonly revision: number | "all";
  }): Promise<void> {
    for (const [key, row] of this.rows) {
      if (
        row.encounterId === input.encounterId &&
        (input.revision === "all" || row.revision === input.revision)
      ) {
        this.rows.delete(key);
      }
    }
  }

  async deleteByCompetition(
    competitionId: TeamMatchContribution["competitionId"],
    organizationId?: TeamMatchContribution["organizationId"],
  ): Promise<void> {
    for (const [key, row] of this.rows) {
      if (
        row.competitionId === competitionId &&
        (organizationId === undefined || row.organizationId === organizationId)
      ) {
        this.rows.delete(key);
      }
    }
  }

  async listByTeam(
    teamId: NonNullable<TeamMatchContribution["teamId"]>,
  ): Promise<TeamMatchContribution[]> {
    return [...this.rows.values()].filter((row) => row.teamId === teamId);
  }

  async listByEncounter(
    encounterId: TeamMatchContribution["encounterId"],
  ): Promise<TeamMatchContribution[]> {
    return [...this.rows.values()].filter((row) => row.encounterId === encounterId);
  }

  async listByCompetition(
    competitionId: TeamMatchContribution["competitionId"],
    organizationId?: TeamMatchContribution["organizationId"],
  ): Promise<TeamMatchContribution[]> {
    return [...this.rows.values()].filter(
      (row) =>
        row.competitionId === competitionId &&
        (organizationId === undefined || row.organizationId === organizationId),
    );
  }
}

class TeamCompetitionStatsRepo implements TeamCompetitionStatsRepository {
  readonly rows = new Map<string, TeamCompetitionStats>();

  async upsert(stats: TeamCompetitionStats): Promise<void> {
    this.rows.set(`${stats.teamId}:${stats.competitionId}`, stats);
  }

  async findByTeamAndCompetition(
    teamId: TeamCompetitionStats["teamId"],
    competitionId: TeamCompetitionStats["competitionId"],
    organizationId?: TeamCompetitionStats["organizationId"],
  ): Promise<TeamCompetitionStats | null> {
    const row = this.rows.get(`${teamId}:${competitionId}`) ?? null;
    return row && (organizationId === undefined || row.organizationId === organizationId)
      ? row
      : null;
  }

  async listByCompetition(
    competitionId: TeamCompetitionStats["competitionId"],
    organizationId?: TeamCompetitionStats["organizationId"],
  ): Promise<TeamCompetitionStats[]> {
    return [...this.rows.values()].filter(
      (row) =>
        row.competitionId === competitionId &&
        (organizationId === undefined || row.organizationId === organizationId),
    );
  }

  async deleteByTeamAndCompetition(
    teamId: TeamCompetitionStats["teamId"],
    competitionId: TeamCompetitionStats["competitionId"],
    organizationId?: TeamCompetitionStats["organizationId"],
  ): Promise<void> {
    const row = this.rows.get(`${teamId}:${competitionId}`);
    if (row && (organizationId === undefined || row.organizationId === organizationId)) {
      this.rows.delete(`${teamId}:${competitionId}`);
    }
  }

  async deleteByCompetition(
    competitionId: TeamCompetitionStats["competitionId"],
    organizationId?: TeamCompetitionStats["organizationId"],
  ): Promise<void> {
    for (const [key, row] of this.rows) {
      if (
        row.competitionId === competitionId &&
        (organizationId === undefined || row.organizationId === organizationId)
      ) {
        this.rows.delete(key);
      }
    }
  }
}

class StandingSnapshotRepository implements CompetitionStandingSnapshotRepository {
  readonly rows = new Map<string, CompetitionStandingSnapshot>();
  writes = 0;

  async upsert(snapshot: CompetitionStandingSnapshot): Promise<void> {
    this.writes += 1;
    this.rows.set(snapshot.competitionId, snapshot);
  }

  async findByCompetition(
    competitionId: CompetitionStandingSnapshot["competitionId"],
    organizationId?: CompetitionStandingSnapshot["organizationId"],
  ): Promise<CompetitionStandingSnapshot | null> {
    const row = this.rows.get(competitionId) ?? null;
    return row && (organizationId === undefined || row.organizationId === organizationId)
      ? row
      : null;
  }

  async deleteByCompetition(
    competitionId: CompetitionStandingSnapshot["competitionId"],
    organizationId?: CompetitionStandingSnapshot["organizationId"],
  ): Promise<void> {
    const row = this.rows.get(competitionId);
    if (row && (organizationId === undefined || row.organizationId === organizationId)) {
      this.rows.delete(competitionId);
    }
  }
}

class RankingSnapshotRepository implements RankingSnapshotRepositoryPort {
  readonly rows = new Map<string, RankingSnapshot>();

  async replaceForCompetition(
    competitionId: RankingSnapshot["competitionId"],
    organizationId: RankingSnapshot["organizationId"],
    snapshots: readonly RankingSnapshot[],
  ): Promise<void> {
    await this.deleteByCompetition(competitionId, organizationId);
    for (const snapshot of snapshots) {
      if (snapshot.organizationId !== organizationId) continue;
      this.rows.set(`${snapshot.competitionId}:${snapshot.kind}`, snapshot);
    }
  }

  async listByCompetition(
    competitionId: RankingSnapshot["competitionId"],
    organizationId?: RankingSnapshot["organizationId"],
  ): Promise<RankingSnapshot[]> {
    return [...this.rows.values()].filter(
      (row) =>
        row.competitionId === competitionId &&
        (organizationId === undefined || row.organizationId === organizationId),
    );
  }

  async findByCompetitionAndKind(
    competitionId: RankingSnapshot["competitionId"],
    organizationId: RankingSnapshot["organizationId"],
    kind: RankingKind,
  ): Promise<RankingSnapshot | null> {
    const row = this.rows.get(`${competitionId}:${kind}`) ?? null;
    return row && row.organizationId === organizationId ? row : null;
  }

  async deleteByCompetition(
    competitionId: RankingSnapshot["competitionId"],
    organizationId?: RankingSnapshot["organizationId"],
  ): Promise<void> {
    for (const [key, row] of this.rows) {
      if (
        row.competitionId === competitionId &&
        (organizationId === undefined || row.organizationId === organizationId)
      ) {
        this.rows.delete(key);
      }
    }
  }
}

function makeHarness(input: {
  readonly results: readonly OfficialResult[];
  readonly resolutions: Readonly<Record<string, PlayerIdentityResolution>>;
  readonly encounter?: EncounterScheduleSnapshot;
  readonly encounters?: readonly EncounterScheduleSnapshot[];
  readonly pointsRules?: CompetitionMatchPointsRules | null;
  readonly getPointsRules?: CompetitionMatchRulesReaderPort["getPointsRules"];
  readonly pointDeductions?: CompetitionPointDeduction[];
  readonly standingStructure?: CompetitionStandingStructure;
}) {
  const byId = new Map(input.results.map((result) => [result.id, result]));
  const officialResults: OfficialResultReaderPort = {
    async getApprovedByEncounter(encounterId) {
      return (
        [...byId.values()]
          .filter((result) => result.encounterId === encounterId && result.status === "approved")
          .sort((left, right) => right.revision - left.revision)[0] ?? null
      );
    },
    async getLatestByEncounter(encounterId) {
      return (
        [...byId.values()]
          .filter((result) => result.encounterId === encounterId)
          .sort((left, right) => right.revision - left.revision)[0] ?? null
      );
    },
    async getById(officialResultId) {
      return byId.get(officialResultId) ?? null;
    },
    async listByCompetition(competitionId) {
      return [...byId.values()].filter((result) => result.competitionId === competitionId);
    },
    async listScoresByCompetition(competitionId) {
      return [...byId.values()].filter(
        (result) => result.competitionId === competitionId && result.status === "approved",
      );
    },
  };
  const identityInputs: PlayerIdentityQuery[] = [];
  const identities: PlayerIdentityResolverPort = {
    async resolveMany(queries) {
      identityInputs.push(...queries);
      return queries.map(
        (query) => input.resolutions[query.externalPlayerId] ?? { status: "unmatched" },
      );
    },
  };
  const contributions = new ContributionRepository();
  const competitionStats = new CompetitionStatsRepository();
  const personalStats = new PersonalStatsRepository();
  const teamContributions = new TeamContributionRepository();
  const teamCompetitionStats = new TeamCompetitionStatsRepo();
  const standings = new StandingSnapshotRepository();
  const reads = { encounters: 0, pointsRules: 0 };
  const getPointsRules: CompetitionMatchRulesReaderPort["getPointsRules"] =
    input.getPointsRules ??
    (async () =>
      input.pointsRules === undefined
        ? {
            winPoints: 3,
            drawPoints: 1,
            lossPoints: 0,
            resolutionMode: "independent_matches",
          }
        : input.pointsRules);
  const matchRules: CompetitionMatchRulesReaderPort = {
    async getPointsRules(query) {
      reads.pointsRules += 1;
      return getPointsRules(query);
    },
  };
  const encountersById = new Map(
    (input.encounters ?? (input.encounter ? [input.encounter] : [])).map((snapshot) => [
      snapshot.encounterId,
      snapshot,
    ]),
  );
  const encounterReader =
    encountersById.size > 0
      ? {
          getById: async (encounterId: EncounterScheduleSnapshot["encounterId"]) => {
            reads.encounters += 1;
            return encountersById.get(encounterId) ?? null;
          },
        }
      : undefined;
  const deductions = input.pointDeductions ?? [];
  const pointDeductions: CompetitionPointDeductionReaderPort = {
    listActive: async () => deductions,
  };
  const standingStructure: CompetitionStandingStructureReaderPort | undefined =
    input.standingStructure && { find: async () => input.standingStructure ?? null };
  const clock = { now: () => new Date("2026-08-11T07:00:00.000Z") };
  const transaction: TransactionPort = { runInTransaction: async (operation) => operation() };
  const events: string[] = [];
  const eventPublisher: EventPublisherPort = {
    async publish(event) {
      events.push(event.eventName);
    },
    async publishMany(batch) {
      events.push(...batch.map((event) => event.eventName));
    },
  };
  const rankings = new RankingSnapshotRepository();
  const rebuildRankings = new RebuildCompetitionRankingsUseCase({
    contributions,
    teamContributions,
    rankings,
    eventPublisher,
    transaction,
    clock,
  });
  const project = new ProjectOfficialResultUseCase({
    officialResults,
    identities,
    contributions,
    competitionStats,
    personalStats,
    teamContributions,
    teamCompetitionStats,
    standings,
    matchRules,
    pointDeductions,
    standingStructure,
    rebuildRankings,
    transaction,
    clock,
    encounterReader,
  });
  return {
    standingStructure,
    deductions,
    pointDeductions,
    byId,
    officialResults,
    identities,
    matchRules,
    clock,
    reads,
    transaction,
    events,
    eventPublisher,
    rankings,
    rebuildRankings,
    project,
    contributions,
    competitionStats,
    personalStats,
    teamContributions,
    teamCompetitionStats,
    standings,
    identityInputs,
    encounterReader,
  };
}

describe("ProjectOfficialResultUseCase", () => {
  it("maps the player's external club to a team for identity resolution and persistence", async () => {
    const result = officialResult({
      players: [player({ externalPlayerId: "matched", externalClubId: "club-1" })],
    });
    const harness = makeHarness({
      results: [result],
      resolutions: {
        matched: {
          status: "matched",
          playerProfileId: "profile-1",
          gameAccountId: "account-1",
        },
      },
      encounter: {
        encounterId: result.encounterId,
        organizationId: result.organizationId,
        competitionId: result.competitionId,
        stageId: asEncounterStageId("stage-1"),
        homeTeamId: asTeamId("home-team"),
        awayTeamId: asTeamId("away-team"),
        scheduledStartAt: new Date("2026-08-10T19:00:00.000Z"),
        officialMatchCount: 1,
        homeExternalClubId: "club-1",
        awayExternalClubId: "club-2",
        providerKey: "ea-clubs",
        acceptsProviderMatches: true,
      },
    });

    expect((await harness.project.execute({ officialResultId: result.id })).isOk()).toBe(true);

    expect(harness.identityInputs).toEqual([
      expect.objectContaining({
        displayName: result.slots.flatMap((slot) =>
          "players" in slot ? slot.players.map((line) => line.displayName) : [],
        )[0],
        organizationId: result.organizationId,
        competitionId: result.competitionId,
        teamId: asTeamId("home-team"),
      }),
    ]);
    expect(await harness.contributions.listByOfficialResult(result.id)).toEqual([
      expect.objectContaining({ teamId: asTeamId("home-team") }),
    ]);
  });

  it("attributes a manual line to the profile it names, without a game account", async () => {
    const base = officialResult({
      homeExternalClubId: "home-team",
      awayExternalClubId: "away-team",
      players: [
        player({ externalPlayerId: "profile-1", externalClubId: "home-team", minutesPlayed: null }),
      ],
    });
    const result: OfficialResult = {
      ...base,
      slots: [
        {
          ...base.slots[0],
          providerMatchRef: { providerKey: "manual", externalId: "capture-1" },
          homeTeamId: asTeamId("home-team"),
          awayTeamId: asTeamId("away-team"),
        },
      ],
    };
    const harness = makeHarness({ results: [result], resolutions: {} });

    expect((await harness.project.execute({ officialResultId: result.id })).isOk()).toBe(true);

    expect(harness.identityInputs).toEqual([]);
    expect(await harness.contributions.listByOfficialResult(result.id)).toMatchObject([
      {
        source: "manual",
        correlationStatus: "matched",
        playerProfileId: "profile-1",
        gameAccountId: null,
        teamId: "home-team",
      },
    ]);
  });

  it("keeps matched, unmatched, and ambiguous correlations while preserving zero and null", async () => {
    const result = officialResult({
      players: [
        player({ externalPlayerId: "matched", goals: 0, assists: null, isMvp: false }),
        player({ externalPlayerId: "unmatched" }),
        player({ externalPlayerId: "ambiguous" }),
      ],
    });
    const harness = makeHarness({
      results: [result],
      resolutions: {
        matched: {
          status: "matched",
          playerProfileId: "profile-1",
          gameAccountId: "account-1",
        },
        ambiguous: { status: "ambiguous" },
      },
    });

    expect((await harness.project.execute({ officialResultId: result.id })).isOk()).toBe(true);

    const contributions = await harness.contributions.listByOfficialResult(result.id);
    expect(contributions).toHaveLength(3);
    expect(contributions.find((row) => row.externalPlayerId === "matched")).toMatchObject({
      playerProfileId: "profile-1",
      gameAccountId: "account-1",
      correlationStatus: "matched",
      goals: 0,
      assists: null,
      isMvp: false,
    });
    expect(contributions.find((row) => row.externalPlayerId === "unmatched")).toMatchObject({
      playerProfileId: null,
      gameAccountId: null,
      correlationStatus: "unmatched",
    });
    expect(contributions.find((row) => row.externalPlayerId === "ambiguous")).toMatchObject({
      playerProfileId: null,
      gameAccountId: null,
      correlationStatus: "ambiguous",
    });
    const aggregate = await harness.competitionStats.findByPlayerAndCompetition(
      "profile-1",
      result.competitionId,
    );
    expect(aggregate?.totals.goals).toBe(0);
    expect(aggregate?.partial.goals).toBe(false);
    expect(aggregate?.partial.assists).toBe(true);
  });

  it("does not duplicate contributions when projecting the same revision twice", async () => {
    const result = officialResult({ players: [player({ externalPlayerId: "matched" })] });
    const harness = makeHarness({
      results: [result],
      resolutions: {
        matched: {
          status: "matched",
          playerProfileId: "profile-1",
          gameAccountId: "account-1",
        },
      },
    });

    expect((await harness.project.execute({ officialResultId: result.id })).isOk()).toBe(true);
    expect((await harness.project.execute({ officialResultId: result.id })).isOk()).toBe(true);

    expect(await harness.contributions.listByOfficialResult(result.id)).toHaveLength(1);
    expect(
      await harness.competitionStats.findByPlayerAndCompetition("profile-1", result.competitionId),
    ).toMatchObject({ matchesPlayed: 1 });
  });

  it("replaces a prior official-result revision and rebuilds aggregates", async () => {
    const revisionOne = officialResult({
      id: "result-r1",
      revision: 1,
      players: [player({ externalPlayerId: "matched", goals: 1 })],
    });
    const revisionTwo = officialResult({
      id: "result-r2",
      revision: 2,
      players: [player({ externalPlayerId: "matched", goals: 3 })],
    });
    const harness = makeHarness({
      results: [revisionOne],
      resolutions: {
        matched: {
          status: "matched",
          playerProfileId: "profile-1",
          gameAccountId: "account-1",
        },
      },
    });

    expect((await harness.project.execute({ officialResultId: revisionOne.id })).isOk()).toBe(true);
    harness.byId.set(revisionTwo.id, revisionTwo);
    expect((await harness.project.execute({ encounterId: revisionTwo.encounterId })).isOk()).toBe(
      true,
    );

    expect(await harness.contributions.listByOfficialResult(revisionOne.id)).toHaveLength(0);
    expect(await harness.contributions.listByOfficialResult(revisionTwo.id)).toMatchObject([
      { revision: 2, goals: 3 },
    ]);
    expect(
      await harness.competitionStats.findByPlayerAndCompetition(
        "profile-1",
        revisionTwo.competitionId,
      ),
    ).toMatchObject({
      matchesPlayed: 1,
      minutes: 90,
      sourceRevisionMax: 2,
      totals: { goals: 3 },
      averages: { goals: 3 },
      per90: { goals: 3 },
    });
  });

  it("clears a voided encounter and removes the aggregates it was the only source of", async () => {
    const approved = officialResult({
      players: [player({ externalPlayerId: "matched", goals: 2 })],
    });
    const harness = makeHarness({
      results: [approved],
      resolutions: {
        matched: {
          status: "matched",
          playerProfileId: "profile-1",
          gameAccountId: "account-1",
        },
      },
    });
    expect((await harness.project.execute({ officialResultId: approved.id })).isOk()).toBe(true);

    harness.byId.set(approved.id, { ...approved, status: "voided" });
    const voided = await harness.project.execute({ officialResultId: approved.id });

    expect(voided.isOk() && voided.value.contributionsProjected).toBe(0);
    expect(await harness.contributions.listByEncounter(approved.encounterId)).toEqual([]);
    expect(
      await harness.competitionStats.findByPlayerAndCompetition(
        "profile-1",
        approved.competitionId,
      ),
    ).toBeNull();
    expect(await harness.personalStats.findByPlayerProfile("profile-1")).toBeNull();
  });

  it("voids a player's only match in one competition and keeps the other competition (#359)", async () => {
    const elsewhere = officialResult({
      id: "result-competition-2",
      encounterId: "encounter-competition-2",
      competitionId: "competition-2",
      players: [player({ externalPlayerId: "matched", goals: 2, minutesPlayed: 90 })],
    });
    const voidedHere = officialResult({
      id: "result-competition-1",
      encounterId: "encounter-competition-1",
      players: [player({ externalPlayerId: "matched", goals: 1, minutesPlayed: 90 })],
    });
    const harness = makeHarness({
      results: [elsewhere, voidedHere],
      resolutions: {
        matched: { status: "matched", playerProfileId: "profile-1", gameAccountId: "account-1" },
      },
    });
    for (const result of [elsewhere, voidedHere]) {
      expect((await harness.project.execute({ officialResultId: result.id })).isOk()).toBe(true);
    }

    harness.byId.set(voidedHere.id, { ...voidedHere, status: "voided" });
    expect((await harness.project.execute({ officialResultId: voidedHere.id })).isOk()).toBe(true);

    expect(
      await harness.competitionStats.findByPlayerAndCompetition(
        "profile-1",
        voidedHere.competitionId,
      ),
    ).toBeNull();
    expect(
      await harness.competitionStats.findByPlayerAndCompetition(
        "profile-1",
        elsewhere.competitionId,
      ),
    ).toMatchObject({ matchesPlayed: 1, totals: { goals: 2 } });
    expect(await harness.personalStats.findByPlayerProfile("profile-1")).toMatchObject({
      matchesPlayed: 1,
      minutes: 90,
      totals: { goals: 2 },
    });
  });

  it("clears the encounter from the latest voided revision instead of restoring an older approval", async () => {
    const revisionOne = officialResult({
      id: "result-r1",
      revision: 1,
      players: [player({ externalPlayerId: "matched", goals: 1 })],
    });
    const revisionTwo = officialResult({
      id: "result-r2",
      revision: 2,
      players: [player({ externalPlayerId: "matched", goals: 3 })],
    });
    const harness = makeHarness({
      results: [revisionOne, revisionTwo],
      resolutions: {
        matched: {
          status: "matched",
          playerProfileId: "profile-1",
          gameAccountId: "account-1",
        },
      },
    });
    expect((await harness.project.execute({ officialResultId: revisionTwo.id })).isOk()).toBe(true);

    harness.byId.set(revisionTwo.id, { ...revisionTwo, status: "voided" });
    const voided = await harness.project.execute({ encounterId: revisionTwo.encounterId });

    expect(voided.isOk() && voided.value).toMatchObject({
      officialResultId: revisionTwo.id,
      revision: 2,
      contributionsProjected: 0,
    });
    expect(await harness.contributions.listByEncounter(revisionTwo.encounterId)).toEqual([]);
    expect(
      await harness.competitionStats.findByPlayerAndCompetition(
        "profile-1",
        revisionTwo.competitionId,
      ),
    ).toBeNull();
  });

  it("leaves newer projected contributions untouched when the result is stale", async () => {
    const stale = officialResult({
      id: "result-r1",
      revision: 1,
      players: [player({ externalPlayerId: "matched", goals: 1 })],
    });
    const newer = officialResult({
      id: "result-r2",
      revision: 2,
      players: [player({ externalPlayerId: "matched", goals: 3 })],
    });
    const harness = makeHarness({
      results: [newer],
      resolutions: {
        matched: {
          status: "matched",
          playerProfileId: "profile-1",
          gameAccountId: "account-1",
        },
      },
    });
    expect((await harness.project.execute({ officialResultId: newer.id })).isOk()).toBe(true);
    harness.byId.set(stale.id, stale);

    const projected = await harness.project.execute({ officialResultId: stale.id });

    expect(projected.isOk() && projected.value.contributionsProjected).toBe(0);
    expect(await harness.contributions.listByEncounter(stale.encounterId)).toMatchObject([
      { officialResultId: newer.id, revision: 2, goals: 3 },
    ]);
  });

  it("rolls personal stats across competitions without an organization membership", async () => {
    const first = officialResult({
      id: "result-1",
      encounterId: "encounter-1",
      competitionId: "competition-1",
      players: [player({ externalPlayerId: "matched", goals: 1, minutesPlayed: 90 })],
    });
    const second = officialResult({
      id: "result-2",
      encounterId: "encounter-2",
      competitionId: "competition-2",
      players: [player({ externalPlayerId: "matched", goals: 2, minutesPlayed: 45 })],
    });
    const harness = makeHarness({
      results: [first, second],
      resolutions: {
        matched: {
          status: "matched",
          playerProfileId: "profile-without-org",
          gameAccountId: "account-1",
        },
      },
    });

    expect((await harness.project.execute({ officialResultId: first.id })).isOk()).toBe(true);
    expect((await harness.project.execute({ officialResultId: second.id })).isOk()).toBe(true);

    expect(await harness.personalStats.findByPlayerProfile("profile-without-org")).toMatchObject({
      matchesPlayed: 2,
      minutes: 135,
      totals: { goals: 3 },
      averages: { goals: 1.5 },
      per90: { goals: 2 },
    });
  });

  it("rebuilds a competition from the latest approved results and skips voided encounters", async () => {
    const retained = officialResult({
      id: "result-retained",
      encounterId: "encounter-retained",
      players: [player({ externalPlayerId: "matched", goals: 3 })],
    });
    const removed = officialResult({
      id: "result-removed",
      encounterId: "encounter-removed",
      players: [player({ externalPlayerId: "matched", goals: 5 })],
    });
    const harness = makeHarness({
      results: [retained, removed],
      resolutions: {
        matched: {
          status: "matched",
          playerProfileId: "profile-1",
          gameAccountId: "account-1",
        },
      },
    });
    await harness.project.execute({ officialResultId: retained.id });
    await harness.project.execute({ officialResultId: removed.id });
    harness.byId.set(removed.id, { ...removed, status: "voided" });
    const events: string[] = [];
    const eventPublisher = {
      async publish(event: { readonly eventName: string }) {
        events.push(event.eventName);
      },
      async publishMany(batch: readonly { readonly eventName: string }[]) {
        events.push(...batch.map((event) => event.eventName));
      },
    };
    const rankings = new RankingSnapshotRepository();
    const rebuildRankings = new RebuildCompetitionRankingsUseCase({
      contributions: harness.contributions,
      teamContributions: harness.teamContributions,
      rankings,
      eventPublisher,
      transaction: { runInTransaction: async (operation) => operation() },
      clock: { now: () => new Date("2026-08-12T12:00:00.000Z") },
    });
    const rebuild = new RebuildCompetitionStatisticsUseCase({
      officialResults: harness.officialResults,
      identities: harness.identities,
      contributions: harness.contributions,
      competitionStats: harness.competitionStats,
      personalStats: harness.personalStats,
      teamContributions: harness.teamContributions,
      teamCompetitionStats: harness.teamCompetitionStats,
      standings: harness.standings,
      matchRules: {
        async getPointsRules() {
          return {
            winPoints: 3,
            drawPoints: 1,
            lossPoints: 0,
            resolutionMode: "independent_matches",
          };
        },
      },
      rebuildRankings,
      transaction: { runInTransaction: async (operation) => operation() },
      clock: { now: () => new Date("2026-08-12T12:00:00.000Z") },
      eventPublisher,
    });

    const rebuilt = await rebuild.execute({
      organizationId: retained.organizationId,
      competitionId: retained.competitionId,
    });

    expect(rebuilt.isOk()).toBe(true);
    expect(await harness.contributions.listByCompetition(retained.competitionId)).toMatchObject([
      { officialResultId: retained.id, goals: 3 },
    ]);
    expect(
      await harness.competitionStats.findByPlayerAndCompetition(
        "profile-1",
        retained.competitionId,
      ),
    ).toMatchObject({ matchesPlayed: 1, totals: { goals: 3 } });
    expect(events).toEqual(["statistics.competition-stats-rebuilt", "statistics.rankings-updated"]);
    expect(await rankings.listByCompetition(retained.competitionId)).toHaveLength(5);
  });

  it("projects matched team contributions and competition aggregates for both sides", async () => {
    const result = officialResult({
      players: [
        player({
          externalPlayerId: "home-1",
          externalClubId: "club-1",
          goals: 1,
          minutesPlayed: 90,
        }),
        player({
          externalPlayerId: "away-1",
          externalClubId: "club-2",
          goals: 0,
          minutesPlayed: 90,
        }),
      ],
    });
    const harness = makeHarness({
      results: [result],
      resolutions: {},
      encounter: defaultEncounter(result),
    });

    expect((await harness.project.execute({ officialResultId: result.id })).isOk()).toBe(true);

    const teams = await harness.teamContributions.listByEncounter(result.encounterId);
    expect(teams).toHaveLength(2);
    expect(teams.find((row) => row.side === "home")).toMatchObject({
      teamId: asTeamId("home-team"),
      correlationStatus: "matched",
      goalsFor: 1,
      goalsAgainst: 0,
      goals: 1,
      minutesPlayed: 90,
    });
    expect(teams.find((row) => row.side === "away")).toMatchObject({
      teamId: asTeamId("away-team"),
      correlationStatus: "matched",
      goalsFor: 0,
      goalsAgainst: 1,
      goals: 0,
    });
    expect(
      await harness.teamCompetitionStats.findByTeamAndCompetition(
        asTeamId("home-team"),
        result.competitionId,
      ),
    ).toMatchObject({
      matchesPlayed: 1,
      totals: { goals: 1 },
      minutes: 90,
    });
    expect(
      await harness.teamCompetitionStats.findByTeamAndCompetition(
        asTeamId("away-team"),
        result.competitionId,
      ),
    ).toMatchObject({
      matchesPlayed: 1,
      totals: { goals: 0 },
    });
  });

  it("counts a walkover as a match played without player lines or team metrics (#356)", async () => {
    const result = administrativeResult({ homeGoals: 3, awayGoals: 0 });
    const harness = makeHarness({
      results: [result],
      resolutions: {},
      encounter: defaultEncounter(result),
    });

    expect((await harness.project.execute({ officialResultId: result.id })).isOk()).toBe(true);

    expect(await harness.contributions.listByOfficialResult(result.id)).toEqual([]);
    const teams = await harness.teamContributions.listByEncounter(result.encounterId);
    expect(teams).toEqual([
      expect.objectContaining({
        side: "home",
        source: "administrative",
        teamId: asTeamId("home-team"),
        correlationStatus: "matched",
        externalClubId: null,
        platform: null,
        gameEdition: null,
        goalsFor: 3,
        goalsAgainst: 0,
        goals: null,
        minutesPlayed: null,
      }),
      expect.objectContaining({
        side: "away",
        source: "administrative",
        teamId: asTeamId("away-team"),
        goalsFor: 0,
        goalsAgainst: 3,
      }),
    ]);
    // The walkover counts as an official match; its metrics stay unobserved, never zero.
    for (const teamId of [asTeamId("home-team"), asTeamId("away-team")]) {
      expect(
        await harness.teamCompetitionStats.findByTeamAndCompetition(teamId, result.competitionId),
      ).toMatchObject({
        matchesPlayed: 1,
        minutes: 0,
        averages: { goals: null, shots: null },
        per90: { goals: null },
        partial: { minutes: true, goals: true, shots: true },
      });
    }
    const table = flatStandings(await harness.standings.findByCompetition(result.competitionId));
    expect(table?.rows.map((row) => [row.teamId, row.points, row.goalsFor])).toEqual([
      [asTeamId("home-team"), 3, 3],
      [asTeamId("away-team"), 0, 0],
    ]);

    harness.byId.set(result.id, { ...result, status: "voided" });
    expect((await harness.project.execute({ officialResultId: result.id })).isOk()).toBe(true);
    expect(await harness.teamCompetitionStats.listByCompetition(result.competitionId)).toEqual([]);
  });

  it("counts both matches of a mixed series and keeps only EA metrics (#356)", async () => {
    const ea = officialResult({
      players: [
        player({ externalPlayerId: "home-1", externalClubId: "club-1", goals: 1 }),
        player({ externalPlayerId: "away-1", externalClubId: "club-2", goals: 0 }),
      ],
    });
    const mixed: OfficialResult = {
      ...ea,
      approvalBasis: "administrative",
      administrativeDecision: { kind: "walkover", winningTeamId: asTeamId("home-team") },
      slots: [
        { ...ea.slots[0], homeTeamId: asTeamId("home-team"), awayTeamId: asTeamId("away-team") },
        administrativeSlot(2, 3, 0),
      ],
    };
    const harness = makeHarness({
      results: [mixed],
      resolutions: {},
      encounter: { ...defaultEncounter(mixed), officialMatchCount: 2 },
    });

    expect((await harness.project.execute({ officialResultId: mixed.id })).isOk()).toBe(true);

    expect(await harness.contributions.listByOfficialResult(mixed.id)).toHaveLength(2);
    expect(await harness.teamContributions.listByEncounter(mixed.encounterId)).toHaveLength(4);
    expect(
      await harness.teamCompetitionStats.findByTeamAndCompetition(
        asTeamId("home-team"),
        mixed.competitionId,
      ),
    ).toMatchObject({
      matchesPlayed: 2,
      totals: { goals: 1 },
      // Averages and rates stay on the EA match, where the metric was observed.
      averages: { goals: 1 },
      minutes: 90,
      partial: { goals: true, minutes: true },
    });
  });

  it("credits the approved teams per leg when only the first provider match is reversed", async () => {
    const first = officialResult({
      homeExternalClubId: "club-2",
      awayExternalClubId: "club-1",
      homeGoals: 1,
      awayGoals: 2,
      players: [
        player({ externalPlayerId: "scorer", externalClubId: "club-1", goals: 2 }),
        player({ externalPlayerId: "rival", externalClubId: "club-2", goals: 1 }),
      ],
    });
    const home = asTeamId("home-team");
    const away = asTeamId("away-team");
    const result: OfficialResult = {
      ...first,
      slots: [
        { ...first.slots[0], homeTeamId: away, awayTeamId: home },
        {
          ...officialResult({ homeGoals: 0, awayGoals: 0 }).slots[0],
          officialSlot: 2,
          providerMatchRef: { providerKey: "ea-clubs", externalId: "second" },
          homeTeamId: home,
          awayTeamId: away,
        },
      ],
    };
    const harness = makeHarness({
      results: [result],
      resolutions: {},
      encounter: { ...defaultEncounter(result), officialMatchCount: 2 },
      pointsRules: {
        winPoints: 3,
        drawPoints: 1,
        lossPoints: 0,
        resolutionMode: "aggregate_score",
      },
    });

    expect((await harness.project.execute({ officialResultId: result.id })).isOk()).toBe(true);
    const projected = statisticsState(harness, result.competitionId);
    expect(flatStandings(projected.standings)?.rows).toMatchObject([
      { teamId: home, played: 1, goalsFor: 2, goalsAgainst: 1, points: 3 },
      { teamId: away, played: 1, goalsFor: 1, goalsAgainst: 2, points: 0 },
    ]);
    expect(harness.identityInputs).toMatchObject([
      { externalPlayerId: "scorer", teamId: home },
      { externalPlayerId: "rival", teamId: away },
    ]);
    expect(await harness.contributions.listByOfficialResult(result.id)).toMatchObject([
      { externalClubId: "club-1", teamId: home },
      { externalClubId: "club-2", teamId: away },
    ]);
    expect(await harness.teamContributions.listByEncounter(result.encounterId)).toMatchObject([
      { officialSlot: 1, teamId: away, externalClubId: "club-2", goalsFor: 1, goals: 1 },
      { officialSlot: 1, teamId: home, externalClubId: "club-1", goalsFor: 2, goals: 2 },
      { officialSlot: 2, teamId: home, externalClubId: "club-1" },
      { officialSlot: 2, teamId: away, externalClubId: "club-2" },
    ]);

    // Simulate the materialized rows from before the per-leg orientation fix.
    // Only derived data is stale. The approved result still carries the right IDs.
    const approved = JSON.stringify(result);
    const swapped = (teamId: typeof home | null) => (teamId === home ? away : home);
    const snapshot = projected.standings!;
    await harness.standings.upsert({
      ...snapshot,
      tables: snapshot.tables.map((table) => ({
        ...table,
        rows: table.rows.map((row) => ({ ...row, teamId: swapped(row.teamId) })),
      })),
    });
    await harness.contributions.saveMany(
      projected.players.map((row) => ({ ...row, teamId: swapped(row.teamId) })),
    );
    await harness.teamContributions.saveMany(
      projected.teams.map((row) =>
        row.officialSlot === 1 ? { ...row, teamId: swapped(row.teamId) } : row,
      ),
    );
    const stale = statisticsState(harness, result.competitionId);
    expect(flatStandings(stale.standings)?.rows[0]).toMatchObject({ teamId: away, points: 3 });
    expect(stale.players).toContainEqual(
      expect.objectContaining({ externalPlayerId: "scorer", teamId: away }),
    );

    const { rebuild } = makeRebuild(harness);
    expect(
      (
        await rebuild.execute({
          organizationId: result.organizationId,
          competitionId: result.competitionId,
        })
      ).isOk(),
    ).toBe(true);
    expect(statisticsState(harness, result.competitionId)).toEqual(projected);
    expect(JSON.stringify(await harness.officialResults.getById(result.id))).toBe(approved);
  });

  it("does not attribute a club explicitly unmatched at approval to the live encounter team", async () => {
    const first = officialResult({
      players: [player({ externalPlayerId: "ghost", externalClubId: "club-1" })],
    });
    const result: OfficialResult = {
      ...first,
      slots: [{ ...first.slots[0], homeTeamId: null, awayTeamId: asTeamId("away-team") }],
    };
    const harness = makeHarness({
      results: [result],
      resolutions: {},
      encounter: defaultEncounter(result),
    });

    expect((await harness.project.execute({ officialResultId: result.id })).isOk()).toBe(true);
    expect(await harness.teamContributions.listByEncounter(result.encounterId)).toMatchObject([
      { teamId: null, correlationStatus: "unmatched" },
      { teamId: asTeamId("away-team"), correlationStatus: "matched" },
    ]);
    expect(await harness.contributions.listByOfficialResult(result.id)).toMatchObject([
      { teamId: null },
    ]);
  });

  it("marks team sides unmatched when no encounter snapshot is available", async () => {
    const result = officialResult({
      players: [player({ externalPlayerId: "ghost", externalClubId: "club-1" })],
      homeExternalClubId: "club-1",
      awayExternalClubId: "club-2",
      homeGoals: 2,
      awayGoals: 1,
    });
    const harness = makeHarness({
      results: [result],
      resolutions: {},
    });

    expect((await harness.project.execute({ officialResultId: result.id })).isOk()).toBe(true);

    const teams = await harness.teamContributions.listByEncounter(result.encounterId);
    expect(teams).toEqual([
      expect.objectContaining({
        side: "home",
        externalClubId: "club-1",
        teamId: null,
        correlationStatus: "unmatched",
        goalsFor: 2,
        goalsAgainst: 1,
      }),
      expect.objectContaining({
        side: "away",
        externalClubId: "club-2",
        teamId: null,
        correlationStatus: "unmatched",
      }),
    ]);
    expect(await harness.teamCompetitionStats.listByCompetition(result.competitionId)).toEqual([]);
  });

  it("maps slot sides to encounter teams even when live connection club ids differ", async () => {
    const result = officialResult({
      players: [
        player({ externalPlayerId: "home-1", externalClubId: "club-1" }),
        player({ externalPlayerId: "away-1", externalClubId: "club-2" }),
      ],
      homeGoals: 1,
      awayGoals: 0,
    });
    const harness = makeHarness({
      results: [result],
      resolutions: {},
      encounter: {
        ...defaultEncounter(result),
        homeExternalClubId: "stale-connection-home",
        awayExternalClubId: "stale-connection-away",
      },
    });

    expect((await harness.project.execute({ officialResultId: result.id })).isOk()).toBe(true);

    const teams = await harness.teamContributions.listByEncounter(result.encounterId);
    expect(teams.find((row) => row.side === "home")).toMatchObject({
      teamId: asTeamId("home-team"),
      correlationStatus: "matched",
      externalClubId: "club-1",
    });
    expect(teams.find((row) => row.side === "away")).toMatchObject({
      teamId: asTeamId("away-team"),
      correlationStatus: "matched",
      externalClubId: "club-2",
    });
  });

  it("clears team contributions and removes team aggregates when the result is voided", async () => {
    const approved = officialResult({
      players: [
        player({ externalPlayerId: "home-1", externalClubId: "club-1", goals: 2 }),
        player({ externalPlayerId: "away-1", externalClubId: "club-2", goals: 0 }),
      ],
    });
    const harness = makeHarness({
      results: [approved],
      resolutions: {},
      encounter: defaultEncounter(approved),
    });
    expect((await harness.project.execute({ officialResultId: approved.id })).isOk()).toBe(true);

    harness.byId.set(approved.id, { ...approved, status: "voided" });
    expect((await harness.project.execute({ officialResultId: approved.id })).isOk()).toBe(true);

    expect(await harness.teamContributions.listByEncounter(approved.encounterId)).toEqual([]);
    expect(await harness.teamCompetitionStats.listByCompetition(approved.competitionId)).toEqual(
      [],
    );
  });

  it("builds standings from a 1-0 result with points and positions", async () => {
    const result = officialResult({
      players: [
        player({ externalPlayerId: "home-1", externalClubId: "club-1" }),
        player({ externalPlayerId: "away-1", externalClubId: "club-2" }),
      ],
      homeGoals: 1,
      awayGoals: 0,
    });
    const harness = makeHarness({
      results: [result],
      resolutions: {},
      encounter: defaultEncounter(result),
    });

    expect((await harness.project.execute({ officialResultId: result.id })).isOk()).toBe(true);

    expect(
      flatStandings(await harness.standings.findByCompetition(result.competitionId)),
    ).toMatchObject({
      formulaVersion: "points-gd-gf-v2",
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
        },
        {
          position: 2,
          teamId: asTeamId("away-team"),
          played: 1,
          wins: 0,
          draws: 0,
          losses: 1,
          goalsFor: 0,
          goalsAgainst: 1,
          goalDifference: -1,
          points: 0,
        },
      ],
    });
  });

  it("orders each team's form by official slot time on projection and on rebuild", async () => {
    const later = officialResult({
      id: "result-later",
      encounterId: "encounter-later",
      homeGoals: 0,
      awayGoals: 1,
      occurredAt: new Date("2026-08-12T19:00:00.000Z"),
    });
    const earlier = officialResult({
      id: "result-earlier",
      encounterId: "encounter-earlier",
      homeGoals: 2,
      awayGoals: 2,
      occurredAt: new Date("2026-08-05T19:00:00.000Z"),
    });
    const harness = makeHarness({
      results: [later, earlier],
      resolutions: {},
      encounters: [defaultEncounter(later), defaultEncounter(earlier)],
    });
    const formByTeam = async () =>
      Object.fromEntries(
        (
          (await harness.standings.findByCompetition(later.competitionId))?.tables[0]?.rows ?? []
        ).map((row) => [row.teamId, row.form]),
      );

    for (const result of [later, earlier]) {
      expect((await harness.project.execute({ officialResultId: result.id })).isOk()).toBe(true);
    }
    expect(await formByTeam()).toEqual({
      "home-team": ["draw", "loss"],
      "away-team": ["draw", "win"],
    });

    const { rebuild } = makeRebuild(harness);
    expect(
      (
        await rebuild.execute({
          organizationId: later.organizationId,
          competitionId: later.competitionId,
        })
      ).isOk(),
    ).toBe(true);
    expect(await formByTeam()).toEqual({
      "home-team": ["draw", "loss"],
      "away-team": ["draw", "win"],
    });
  });

  it("breaks standings ties by goal difference then goals for", async () => {
    const first = officialResult({
      id: "result-1",
      encounterId: "encounter-1",
      homeGoals: 2,
      awayGoals: 0,
      players: [
        player({ externalPlayerId: "a", externalClubId: "club-1" }),
        player({ externalPlayerId: "b", externalClubId: "club-2" }),
      ],
    });
    const second = officialResult({
      id: "result-2",
      encounterId: "encounter-2",
      homeGoals: 3,
      awayGoals: 1,
      homeExternalClubId: "club-3",
      awayExternalClubId: "club-4",
      players: [
        player({ externalPlayerId: "c", externalClubId: "club-3" }),
        player({ externalPlayerId: "d", externalClubId: "club-4" }),
      ],
    });
    const harness = makeHarness({
      results: [first],
      resolutions: {},
      encounter: defaultEncounter(first),
    });
    expect((await harness.project.execute({ officialResultId: first.id })).isOk()).toBe(true);

    harness.byId.set(second.id, second);
    const projectSecond = new ProjectOfficialResultUseCase({
      officialResults: harness.officialResults,
      identities: {
        async resolveMany(queries) {
          return queries.map(() => ({ status: "unmatched" }));
        },
      },
      contributions: harness.contributions,
      competitionStats: harness.competitionStats,
      personalStats: harness.personalStats,
      teamContributions: harness.teamContributions,
      teamCompetitionStats: harness.teamCompetitionStats,
      standings: harness.standings,
      matchRules: {
        async getPointsRules() {
          return {
            winPoints: 3,
            drawPoints: 1,
            lossPoints: 0,
            resolutionMode: "independent_matches",
          };
        },
      },
      transaction: { runInTransaction: async (operation) => operation() },
      clock: { now: () => new Date("2026-08-11T07:00:00.000Z") },
      encounterReader: {
        getById: async (encounterId) =>
          encounterId === second.encounterId
            ? {
                encounterId: second.encounterId,
                organizationId: second.organizationId,
                competitionId: second.competitionId,
                stageId: asEncounterStageId("stage-1"),
                homeTeamId: asTeamId("team-c"),
                awayTeamId: asTeamId("team-d"),
                scheduledStartAt: new Date("2026-08-10T19:00:00.000Z"),
                officialMatchCount: 1,
                homeExternalClubId: "club-3",
                awayExternalClubId: "club-4",
                providerKey: "ea-clubs",
                acceptsProviderMatches: true,
              }
            : defaultEncounter(first),
      },
    });
    expect((await projectSecond.execute({ officialResultId: second.id })).isOk()).toBe(true);

    const snapshot = await harness.standings.findByCompetition(first.competitionId);
    expect(snapshot?.tables[0]?.rows.map((row) => row.teamId)).toEqual([
      asTeamId("team-c"),
      asTeamId("home-team"),
      asTeamId("team-d"),
      asTeamId("away-team"),
    ]);
    expect(snapshot?.tables[0]?.rows[0]).toMatchObject({
      points: 3,
      goalDifference: 2,
      goalsFor: 3,
    });
    expect(snapshot?.tables[0]?.rows[1]).toMatchObject({
      points: 3,
      goalDifference: 2,
      goalsFor: 2,
    });
  });

  it("removes the standings snapshot when the only result is voided", async () => {
    const approved = officialResult({
      players: [
        player({ externalPlayerId: "home-1", externalClubId: "club-1" }),
        player({ externalPlayerId: "away-1", externalClubId: "club-2" }),
      ],
    });
    const harness = makeHarness({
      results: [approved],
      resolutions: {},
      encounter: defaultEncounter(approved),
    });
    expect((await harness.project.execute({ officialResultId: approved.id })).isOk()).toBe(true);

    harness.byId.set(approved.id, { ...approved, status: "voided" });
    expect((await harness.project.execute({ officialResultId: approved.id })).isOk()).toBe(true);

    // No table is left: the snapshot goes with the only result instead of keeping empty rows.
    expect(await harness.standings.findByCompetition(approved.competitionId)).toBeNull();
  });

  it("replaces standings on equal revision and skips only when projected revision is newer", async () => {
    const revisionOne = officialResult({
      id: "result-r1",
      revision: 1,
      homeGoals: 1,
      awayGoals: 0,
      players: [
        player({ externalPlayerId: "home-1", externalClubId: "club-1" }),
        player({ externalPlayerId: "away-1", externalClubId: "club-2" }),
      ],
    });
    const revisionTwo = officialResult({
      id: "result-r2",
      revision: 2,
      homeGoals: 2,
      awayGoals: 2,
      players: [
        player({ externalPlayerId: "home-1", externalClubId: "club-1" }),
        player({ externalPlayerId: "away-1", externalClubId: "club-2" }),
      ],
    });
    const harness = makeHarness({
      results: [revisionOne],
      resolutions: {},
      encounter: defaultEncounter(revisionOne),
    });
    expect((await harness.project.execute({ officialResultId: revisionOne.id })).isOk()).toBe(true);
    expect((await harness.project.execute({ officialResultId: revisionOne.id })).isOk()).toBe(true);
    expect(await harness.teamContributions.listByEncounter(revisionOne.encounterId)).toHaveLength(
      2,
    );

    harness.byId.set(revisionTwo.id, revisionTwo);
    expect((await harness.project.execute({ encounterId: revisionTwo.encounterId })).isOk()).toBe(
      true,
    );
    expect(
      flatStandings(await harness.standings.findByCompetition(revisionTwo.competitionId)),
    ).toMatchObject({
      rows: [
        expect.objectContaining({ teamId: asTeamId("away-team"), points: 1, draws: 1 }),
        expect.objectContaining({ teamId: asTeamId("home-team"), points: 1, draws: 1 }),
      ],
    });

    harness.byId.set(revisionOne.id, revisionOne);
    const stale = await harness.project.execute({ officialResultId: revisionOne.id });
    expect(stale.isOk() && stale.value.contributionsProjected).toBe(0);
    expect(
      flatStandings(await harness.standings.findByCompetition(revisionOne.competitionId)),
    ).toMatchObject({
      rows: [
        expect.objectContaining({ draws: 1, points: 1 }),
        expect.objectContaining({ draws: 1, points: 1 }),
      ],
    });
  });

  it("mixed-void-drops-encounter-not-slot removes the knockout encounter as one PJ", async () => {
    const regular = officialResult({
      id: "result-regular",
      encounterId: "encounter-regular",
      homeGoals: 1,
      awayGoals: 0,
      players: [
        player({ externalPlayerId: "home-1", externalClubId: "club-1" }),
        player({ externalPlayerId: "away-1", externalClubId: "club-2" }),
      ],
    });
    const knockout = twoLegResult({
      id: "result-knockout",
      encounterId: "encounter-knockout",
      homeGoalsFirst: 1,
      awayGoalsFirst: 0,
      homeGoalsSecond: 0,
      awayGoalsSecond: 2,
    });
    const regularStageId = asEncounterStageId("plan:fixture:stage:1");
    const knockoutStageId = asEncounterStageId("plan:fixture:stage:2");
    const harness = makeHarness({
      results: [regular, knockout],
      resolutions: {},
      encounters: [
        {
          ...defaultEncounter(regular),
          stageId: regularStageId,
          officialMatchCount: 1,
        },
        {
          ...defaultEncounter(knockout),
          stageId: knockoutStageId,
          officialMatchCount: 2,
        },
      ],
      getPointsRules: async (query) => ({
        winPoints: 3,
        drawPoints: 1,
        lossPoints: 0,
        resolutionMode:
          query.stageId === knockoutStageId ? "aggregate_score" : "independent_matches",
      }),
    });

    expect((await harness.project.execute({ officialResultId: regular.id })).isOk()).toBe(true);
    expect((await harness.project.execute({ officialResultId: knockout.id })).isOk()).toBe(true);
    expect(
      flatStandings(await harness.standings.findByCompetition(regular.competitionId)),
    ).toMatchObject({
      rows: expect.arrayContaining([
        expect.objectContaining({
          teamId: asTeamId("home-team"),
          played: 2,
          wins: 1,
          losses: 1,
          points: 3,
          goalsFor: 2,
          goalsAgainst: 2,
        }),
      ]),
    });
    expect(
      (await harness.teamContributions.listByEncounter(knockout.encounterId)).map(
        (row) => row.resolutionMode,
      ),
    ).toEqual(["aggregate_score", "aggregate_score", "aggregate_score", "aggregate_score"]);

    harness.byId.set(knockout.id, { ...knockout, status: "voided" });
    expect((await harness.project.execute({ officialResultId: knockout.id })).isOk()).toBe(true);

    expect(
      flatStandings(await harness.standings.findByCompetition(regular.competitionId)),
    ).toMatchObject({
      rows: [
        expect.objectContaining({
          teamId: asTeamId("home-team"),
          played: 1,
          points: 3,
        }),
        expect.objectContaining({
          teamId: asTeamId("away-team"),
          played: 1,
          points: 0,
        }),
      ],
    });
  });

  it("keeps frozen resolutionMode on earlier encounters when live rules change", async () => {
    let liveMode: StandingResolutionMode = "independent_matches";
    const first = officialResult({
      id: "result-a",
      encounterId: "encounter-a",
      homeGoals: 1,
      awayGoals: 0,
    });
    const second = twoLegResult({
      id: "result-b",
      encounterId: "encounter-b",
      homeGoalsFirst: 1,
      awayGoalsFirst: 0,
      homeGoalsSecond: 0,
      awayGoalsSecond: 2,
    });
    const harness = makeHarness({
      results: [first, second],
      resolutions: {},
      encounters: [
        defaultEncounter(first),
        {
          ...defaultEncounter(second),
          officialMatchCount: 2,
        },
      ],
      getPointsRules: async () => ({
        winPoints: 3,
        drawPoints: 1,
        lossPoints: 0,
        resolutionMode: liveMode,
      }),
    });

    expect((await harness.project.execute({ officialResultId: first.id })).isOk()).toBe(true);
    liveMode = "aggregate_score";
    expect((await harness.project.execute({ officialResultId: second.id })).isOk()).toBe(true);

    expect(
      (await harness.teamContributions.listByEncounter(first.encounterId)).map(
        (row) => row.resolutionMode,
      ),
    ).toEqual(["independent_matches", "independent_matches"]);
    expect(
      (await harness.teamContributions.listByEncounter(second.encounterId)).map(
        (row) => row.resolutionMode,
      ),
    ).toEqual(["aggregate_score", "aggregate_score", "aggregate_score", "aggregate_score"]);
    expect(
      flatStandings(await harness.standings.findByCompetition(first.competitionId)),
    ).toMatchObject({
      rows: expect.arrayContaining([
        expect.objectContaining({
          teamId: asTeamId("home-team"),
          played: 2,
          wins: 1,
          losses: 1,
          points: 3,
        }),
      ]),
    });
  });

  it("rebuild keeps frozen resolutionMode after live rules change", async () => {
    let liveMode: StandingResolutionMode = "independent_matches";
    const points = () => ({
      winPoints: 3,
      drawPoints: 1,
      lossPoints: 0,
      resolutionMode: liveMode,
    });
    const first = officialResult({
      id: "result-a",
      encounterId: "encounter-a",
      homeGoals: 1,
      awayGoals: 0,
    });
    const second = twoLegResult({
      id: "result-b",
      encounterId: "encounter-b",
      homeGoalsFirst: 1,
      awayGoalsFirst: 0,
      homeGoalsSecond: 0,
      awayGoalsSecond: 2,
    });
    const harness = makeHarness({
      results: [first, second],
      resolutions: {},
      encounters: [
        defaultEncounter(first),
        {
          ...defaultEncounter(second),
          officialMatchCount: 2,
        },
      ],
      getPointsRules: async () => points(),
    });

    expect((await harness.project.execute({ officialResultId: first.id })).isOk()).toBe(true);
    liveMode = "aggregate_score";
    expect((await harness.project.execute({ officialResultId: second.id })).isOk()).toBe(true);
    const standingsAfterProject = await harness.standings.findByCompetition(first.competitionId);
    const modesAfterProject = {
      a: (await harness.teamContributions.listByEncounter(first.encounterId)).map(
        (row) => row.resolutionMode,
      ),
      b: (await harness.teamContributions.listByEncounter(second.encounterId)).map(
        (row) => row.resolutionMode,
      ),
    };

    liveMode = "independent_matches";
    const eventPublisher = {
      async publish() {},
      async publishMany() {},
    };
    const rankings = new RankingSnapshotRepository();
    const rebuild = new RebuildCompetitionStatisticsUseCase({
      officialResults: harness.officialResults,
      identities: harness.identities,
      contributions: harness.contributions,
      competitionStats: harness.competitionStats,
      personalStats: harness.personalStats,
      teamContributions: harness.teamContributions,
      teamCompetitionStats: harness.teamCompetitionStats,
      standings: harness.standings,
      matchRules: { getPointsRules: async () => points() },
      encounterReader: harness.encounterReader,
      rebuildRankings: new RebuildCompetitionRankingsUseCase({
        contributions: harness.contributions,
        teamContributions: harness.teamContributions,
        rankings,
        eventPublisher,
        transaction: { runInTransaction: async (operation) => operation() },
        clock: { now: () => new Date("2026-08-12T12:00:00.000Z") },
      }),
      transaction: { runInTransaction: async (operation) => operation() },
      clock: { now: () => new Date("2026-08-12T12:00:00.000Z") },
      eventPublisher,
    });

    expect(
      (
        await rebuild.execute({
          organizationId: first.organizationId,
          competitionId: first.competitionId,
        })
      ).isOk(),
    ).toBe(true);
    expect(
      (await harness.teamContributions.listByEncounter(first.encounterId)).map(
        (row) => row.resolutionMode,
      ),
    ).toEqual(modesAfterProject.a);
    expect(
      (await harness.teamContributions.listByEncounter(second.encounterId)).map(
        (row) => row.resolutionMode,
      ),
    ).toEqual(modesAfterProject.b);
    expect(
      flatStandings(await harness.standings.findByCompetition(first.competitionId)),
    ).toMatchObject({
      rows: standingsAfterProject?.tables[0]?.rows,
    });
  });

  it("keeps league win 3 and playoff win 5 after incremental project and rebuild", async () => {
    const regularStageId = asEncounterStageId("plan:fixture:stage:1");
    const knockoutStageId = asEncounterStageId("plan:fixture:stage:2");
    const league = officialResult({
      id: "result-league",
      encounterId: "encounter-league",
      homeGoals: 1,
      awayGoals: 0,
    });
    const playoff = officialResult({
      id: "result-playoff",
      encounterId: "encounter-playoff",
      homeGoals: 1,
      awayGoals: 0,
    });
    const getPointsRules = async (
      query: Parameters<CompetitionMatchRulesReaderPort["getPointsRules"]>[0],
    ) => ({
      winPoints: query.stageId === knockoutStageId ? 5 : 3,
      drawPoints: 1,
      lossPoints: 0,
      resolutionMode: "independent_matches" as const,
    });
    const harness = makeHarness({
      results: [league, playoff],
      resolutions: {},
      encounters: [
        {
          ...defaultEncounter(league),
          stageId: regularStageId,
        },
        {
          ...defaultEncounter(playoff),
          stageId: knockoutStageId,
        },
      ],
      getPointsRules,
    });

    expect((await harness.project.execute({ officialResultId: league.id })).isOk()).toBe(true);
    expect((await harness.project.execute({ officialResultId: playoff.id })).isOk()).toBe(true);
    const homeAfterProject = (
      await harness.standings.findByCompetition(league.competitionId)
    )?.tables[0]?.rows.find((row) => row.teamId === asTeamId("home-team"));
    expect(homeAfterProject).toMatchObject({
      played: 2,
      wins: 2,
      losses: 0,
      points: 8,
    });

    const eventPublisher = {
      async publish() {},
      async publishMany() {},
    };
    const rankings = new RankingSnapshotRepository();
    const rebuild = new RebuildCompetitionStatisticsUseCase({
      officialResults: harness.officialResults,
      identities: harness.identities,
      contributions: harness.contributions,
      competitionStats: harness.competitionStats,
      personalStats: harness.personalStats,
      teamContributions: harness.teamContributions,
      teamCompetitionStats: harness.teamCompetitionStats,
      standings: harness.standings,
      matchRules: { getPointsRules },
      encounterReader: harness.encounterReader,
      rebuildRankings: new RebuildCompetitionRankingsUseCase({
        contributions: harness.contributions,
        teamContributions: harness.teamContributions,
        rankings,
        eventPublisher,
        transaction: { runInTransaction: async (operation) => operation() },
        clock: { now: () => new Date("2026-08-12T12:00:00.000Z") },
      }),
      transaction: { runInTransaction: async (operation) => operation() },
      clock: { now: () => new Date("2026-08-12T12:00:00.000Z") },
      eventPublisher,
    });

    expect(
      (
        await rebuild.execute({
          organizationId: league.organizationId,
          competitionId: league.competitionId,
        })
      ).isOk(),
    ).toBe(true);
    expect(
      flatStandings(await harness.standings.findByCompetition(league.competitionId)),
    ).toMatchObject({
      rows: expect.arrayContaining([
        expect.objectContaining({
          teamId: asTeamId("home-team"),
          played: 2,
          wins: 2,
          points: 8,
        }),
      ]),
    });
  });
});

describe("standings split by group (#359)", () => {
  const structure: CompetitionStandingStructure = {
    tables: [
      {
        stageId: "plan-1:stage:1",
        stageKind: "groups",
        stageOrder: 1,
        groupId: "group-1",
        groupLabel: "A",
        teamIds: [asTeamId("home-team"), asTeamId("away-team")],
        encounterIds: [asEncounterId("group-a-1")],
        qualifyingSpots: 2,
      },
      {
        stageId: "plan-1:stage:1",
        stageKind: "groups",
        stageOrder: 1,
        groupId: "group-2",
        groupLabel: "B",
        teamIds: [asTeamId("b-1"), asTeamId("b-2")],
        encounterIds: [asEncounterId("group-b-1")],
        qualifyingSpots: 2,
      },
    ],
  };

  it("keeps a quarter-final result out of the group table on projection and on rebuild", async () => {
    const group = officialResult({
      id: "result-group",
      encounterId: "group-a-1",
      homeGoals: 1,
      awayGoals: 1,
    });
    const quarterFinal = officialResult({
      id: "result-quarter-final",
      encounterId: "quarter-final-1",
      homeGoals: 5,
      awayGoals: 0,
      players: [player({ externalPlayerId: "scorer", externalClubId: "club-1", goals: 5 })],
    });
    const harness = makeHarness({
      results: [group, quarterFinal],
      resolutions: {},
      encounters: [group, quarterFinal].map((result) => defaultEncounter(result)),
      standingStructure: structure,
    });
    for (const result of [group, quarterFinal]) {
      expect((await harness.project.execute({ officialResultId: result.id })).isOk()).toBe(true);
    }

    const projected = await harness.standings.findByCompetition(group.competitionId);
    expect(projected?.tables.map((table) => table.groupLabel)).toEqual(["A"]);
    expect(projected?.tables[0]?.rows).toEqual([
      expect.objectContaining({ teamId: "away-team", played: 1, goalsFor: 1, points: 1 }),
      expect.objectContaining({ teamId: "home-team", played: 1, goalsFor: 1, points: 1 }),
    ]);
    // The knockout result still counts for the Team aggregate.
    expect(
      await harness.teamCompetitionStats.findByTeamAndCompetition(
        asTeamId("home-team"),
        group.competitionId,
      ),
    ).toMatchObject({ matchesPlayed: 2 });

    const { rebuild } = makeRebuild(harness);
    expect(
      (
        await rebuild.execute({
          organizationId: group.organizationId,
          competitionId: group.competitionId,
        })
      ).isOk(),
    ).toBe(true);
    expect((await harness.standings.findByCompetition(group.competitionId))?.tables).toEqual(
      projected?.tables,
    );
  });
});

describe("RebuildCompetitionStatisticsUseCase", () => {
  const competitionId = asCompetitionId("competition-1");
  const matched = (playerProfileId: string): PlayerIdentityResolution => ({
    status: "matched",
    playerProfileId,
    gameAccountId: `account-${playerProfileId}`,
  });

  it.each([10, 20, 40])(
    "rebuilds %i results with one standings write and reads linear in the result count",
    async (size) => {
      const results = Array.from({ length: size }, (_, index) =>
        officialResult({
          id: `result-${index}`,
          encounterId: `encounter-${index}`,
          players: [player({ externalPlayerId: "scorer" })],
        }),
      );
      const harness = makeHarness({
        results,
        resolutions: { scorer: matched("profile-1") },
        encounters: results.map(defaultEncounter),
      });
      const { rebuild, rankingRebuilds } = makeRebuild(harness);

      const rebuilt = await rebuild.execute({
        organizationId: asOrganizationId("organization-1"),
        competitionId,
      });

      expect(rebuilt.isOk() && rebuilt.value).toEqual({
        competitionId,
        officialResultsProjected: size,
        contributionsProjected: size,
      });
      expect(harness.standings.writes).toBe(1);
      expect(rankingRebuilds()).toBe(1);
      expect(harness.reads.encounters).toBeLessThanOrEqual(2 * size);
      expect(harness.reads.pointsRules).toBeLessThanOrEqual(2 * size);
      expect(
        (await harness.standings.findByCompetition(competitionId))?.tables[0]?.rows.find(
          (row) => row.teamId === asTeamId("home-team"),
        ),
      ).toMatchObject({ played: size, wins: size, points: 3 * size });
      expect(
        await harness.competitionStats.findByPlayerAndCompetition("profile-1", competitionId),
      ).toMatchObject({ matchesPlayed: size, totals: { goals: size } });
    },
  );

  it("rebuilds the same state that projecting each official result produced", async () => {
    const knockoutStageId = asEncounterStageId("stage-knockout");
    const lineup = (goals: number) => [
      player({ externalPlayerId: "home-player", externalClubId: "club-1", goals }),
      player({ externalPlayerId: "away-player", externalClubId: "club-2", goals: 1 }),
      player({ externalPlayerId: "ghost", externalClubId: "club-2", goals: 0 }),
    ];
    const single = officialResult({
      id: "result-single",
      encounterId: "encounter-single",
      homeGoals: 2,
      awayGoals: 1,
      players: lineup(2),
    });
    const twoLeg = twoLegResult({
      id: "result-two-leg",
      encounterId: "encounter-two-leg",
      homeGoalsFirst: 1,
      awayGoalsFirst: 0,
      homeGoalsSecond: 0,
      awayGoalsSecond: 2,
    });
    const aggregate: OfficialResult = {
      ...twoLeg,
      slots: twoLeg.slots.map((slot) => ({ ...slot, players: lineup(slot.homeGoals) })),
    };
    const corrected = officialResult({
      id: "result-corrected-1",
      encounterId: "encounter-corrected",
      homeGoals: 5,
      awayGoals: 0,
      players: lineup(5),
    });
    const correction = {
      ...officialResult({
        id: "result-corrected-2",
        encounterId: "encounter-corrected",
        homeGoals: 1,
        awayGoals: 1,
        players: lineup(1),
      }),
      revision: 2,
    };
    const voidable = officialResult({
      id: "result-voided-1",
      encounterId: "encounter-voided",
      homeGoals: 4,
      awayGoals: 0,
      players: lineup(4),
    });
    const voided: OfficialResult = {
      ...voidable,
      id: "result-voided-2",
      revision: 2,
      status: "voided",
    };
    let liveMode: StandingResolutionMode = "aggregate_score";
    const harness = makeHarness({
      results: [single, aggregate, corrected, correction, voidable, voided],
      resolutions: { "home-player": matched("profile-1"), "away-player": matched("profile-2") },
      encounters: [
        defaultEncounter(single),
        {
          ...defaultEncounter(aggregate),
          stageId: knockoutStageId,
          officialMatchCount: 2,
        },
        defaultEncounter(corrected),
        defaultEncounter(voidable),
      ],
      getPointsRules: async (query) => ({
        winPoints: 3,
        drawPoints: 1,
        lossPoints: 0,
        resolutionMode: query.stageId === knockoutStageId ? liveMode : "independent_matches",
      }),
    });
    harness.byId.delete(correction.id);
    harness.byId.delete(voided.id);
    for (const result of [single, aggregate, corrected, voidable]) {
      expect((await harness.project.execute({ officialResultId: result.id })).isOk()).toBe(true);
    }
    for (const revision of [correction, voided]) {
      harness.byId.set(revision.id, revision);
      expect((await harness.project.execute({ officialResultId: revision.id })).isOk()).toBe(true);
    }
    const projected = statisticsState(harness, competitionId);
    expect(projected.teams.filter((row) => row.encounterId === aggregate.encounterId)).toEqual(
      expect.arrayContaining([expect.objectContaining({ resolutionMode: "aggregate_score" })]),
    );
    expect(projected.players.map((row) => row.officialResultId)).not.toContain(corrected.id);
    expect(projected.players.map((row) => row.encounterId)).not.toContain(voided.encounterId);
    expect(projected.personalStats["profile-1"]).toMatchObject({
      matchesPlayed: 4,
      totals: { goals: 2 + 1 + 0 + 1 },
    });

    liveMode = "independent_matches";
    const { rebuild } = makeRebuild(harness);
    const rebuilt = await rebuild.execute({
      organizationId: asOrganizationId("organization-1"),
      competitionId,
    });

    expect(rebuilt.isOk() && rebuilt.value).toEqual({
      competitionId,
      officialResultsProjected: 3,
      contributionsProjected: 12,
    });
    expect(statisticsState(harness, competitionId)).toEqual(projected);
  });

  it("keeps personal stats from other competitions and removes players left without contributions", async () => {
    const otherCompetition = officialResult({
      id: "result-other",
      encounterId: "encounter-other",
      competitionId: "competition-2",
      players: [player({ externalPlayerId: "veteran", goals: 2, minutesPlayed: 90 })],
    });
    const kept = officialResult({
      id: "result-kept",
      encounterId: "encounter-kept",
      players: [player({ externalPlayerId: "veteran", goals: 1, minutesPlayed: 45 })],
    });
    const dropped = officialResult({
      id: "result-dropped",
      encounterId: "encounter-dropped",
      players: [player({ externalPlayerId: "rookie", goals: 3 })],
    });
    const harness = makeHarness({
      results: [otherCompetition, kept, dropped],
      resolutions: { veteran: matched("profile-veteran"), rookie: matched("profile-rookie") },
    });
    for (const result of [otherCompetition, kept, dropped]) {
      await harness.project.execute({ officialResultId: result.id });
    }
    harness.byId.set(dropped.id, { ...dropped, status: "voided" });
    const { rebuild } = makeRebuild(harness);

    expect(
      (
        await rebuild.execute({ organizationId: asOrganizationId("organization-1"), competitionId })
      ).isOk(),
    ).toBe(true);

    expect(await harness.personalStats.findByPlayerProfile("profile-veteran")).toMatchObject({
      matchesPlayed: 2,
      minutes: 135,
      totals: { goals: 3 },
    });
    expect(
      await harness.competitionStats.findByPlayerAndCompetition("profile-veteran", competitionId),
    ).toMatchObject({ matchesPlayed: 1, totals: { goals: 1 } });
    expect(
      await harness.competitionStats.findByPlayerAndCompetition(
        "profile-veteran",
        asCompetitionId("competition-2"),
      ),
    ).toMatchObject({ matchesPlayed: 1, totals: { goals: 2 } });
    expect(
      await harness.competitionStats.findByPlayerAndCompetition("profile-rookie", competitionId),
    ).toBeNull();
    expect(await harness.personalStats.findByPlayerProfile("profile-rookie")).toBeNull();
  });

  it("rebuilds official results plus active deductions to the table the projection produced", async () => {
    const result = officialResult({
      players: [
        player({ externalPlayerId: "home-1", externalClubId: "club-1" }),
        player({ externalPlayerId: "away-1", externalClubId: "club-2" }),
      ],
      homeGoals: 1,
      awayGoals: 0,
    });
    const harness = makeHarness({
      results: [result],
      resolutions: {},
      encounter: defaultEncounter(result),
      pointDeductions: [{ teamId: asTeamId("home-team"), points: 4 }],
    });
    await harness.project.execute({ officialResultId: result.id });
    const projected = await harness.standings.findByCompetition(competitionId);

    const rebuilt = await makeRebuild(harness).rebuild.execute({
      organizationId: asOrganizationId("organization-1"),
      competitionId,
    });

    expect(rebuilt.isOk()).toBe(true);
    expect(
      projected?.tables[0]?.rows.map(({ teamId, points, pointsDeducted }) => ({
        teamId,
        points,
        pointsDeducted,
      })),
    ).toEqual([
      { teamId: asTeamId("away-team"), points: 0, pointsDeducted: 0 },
      { teamId: asTeamId("home-team"), points: -1, pointsDeducted: 4 },
    ]);
    expect((await harness.standings.findByCompetition(competitionId))?.tables[0]?.rows).toEqual(
      projected?.tables[0]?.rows,
    );
  });

  it("restores the points once the deduction is no longer active", async () => {
    const result = officialResult({
      players: [player({ externalPlayerId: "home-1", externalClubId: "club-1" })],
      homeGoals: 1,
      awayGoals: 0,
    });
    const harness = makeHarness({
      results: [result],
      resolutions: {},
      encounter: defaultEncounter(result),
      pointDeductions: [{ teamId: asTeamId("home-team"), points: 2 }],
    });
    await harness.project.execute({ officialResultId: result.id });
    harness.deductions.length = 0;

    await makeRebuild(harness).rebuild.execute({
      organizationId: asOrganizationId("organization-1"),
      competitionId,
    });

    expect(
      (await harness.standings.findByCompetition(competitionId))?.tables[0]?.rows.find(
        (row) => row.teamId === asTeamId("home-team"),
      ),
    ).toMatchObject({ points: 3, pointsDeducted: 0 });
  });

  it("keeps a table for a deduction on a competition without official results", async () => {
    const harness = makeHarness({
      results: [],
      resolutions: {},
      pointDeductions: [{ teamId: asTeamId("idle-team"), points: 3 }],
    });

    await makeRebuild(harness).rebuild.execute({
      competitionId,
      organizationId: asOrganizationId("organization-1"),
    });

    expect((await harness.standings.findByCompetition(competitionId))?.tables[0]?.rows).toEqual([
      expect.objectContaining({ teamId: asTeamId("idle-team"), played: 0, points: -3 }),
    ]);
  });

  it("clears every projection when the competition has no approved results left", async () => {
    const only = officialResult({ players: [player({ externalPlayerId: "solo" })] });
    const harness = makeHarness({
      results: [only],
      resolutions: { solo: matched("profile-solo") },
    });
    await harness.project.execute({ officialResultId: only.id });
    harness.byId.set(only.id, { ...only, status: "voided" });
    const { rebuild } = makeRebuild(harness);

    const rebuilt = await rebuild.execute({
      organizationId: asOrganizationId("organization-1"),
      competitionId,
    });

    expect(rebuilt.isOk() && rebuilt.value).toEqual({
      competitionId,
      officialResultsProjected: 0,
      contributionsProjected: 0,
    });
    expect(await harness.contributions.listByCompetition(competitionId)).toEqual([]);
    expect(await harness.teamContributions.listByCompetition(competitionId)).toEqual([]);
    expect(await harness.standings.findByCompetition(competitionId)).toBeNull();
    expect(await harness.rankings.listByCompetition(competitionId)).toEqual([]);
    expect(
      await harness.competitionStats.findByPlayerAndCompetition("profile-solo", competitionId),
    ).toBeNull();
  });

  it("throws out of the rebuild transaction when projecting a result fails", async () => {
    const first = officialResult({
      id: "result-1",
      encounterId: "encounter-1",
      players: [player({ externalPlayerId: "fine" })],
    });
    const second = officialResult({
      id: "result-2",
      encounterId: "encounter-2",
      players: [player({ externalPlayerId: "broken" })],
    });
    const harness = makeHarness({ results: [first, second], resolutions: {} });
    const failure = new Error("identity resolver unavailable");
    const outcomes: string[] = [];
    const { rebuild, rankingRebuilds } = makeRebuild(harness, {
      identities: {
        async resolveMany(queries) {
          if (queries.some((query) => query.externalPlayerId === "broken")) throw failure;
          return queries.map(() => ({ status: "unmatched" }));
        },
      },
      transaction: {
        async runInTransaction(operation) {
          try {
            const value = await operation();
            outcomes.push("commit");
            return value;
          } catch (error) {
            outcomes.push("rollback");
            throw error;
          }
        },
      },
    });

    await expect(
      rebuild.execute({ organizationId: asOrganizationId("organization-1"), competitionId }),
    ).rejects.toBe(failure);
    expect(outcomes).toEqual(["rollback"]);
    expect(harness.standings.writes).toBe(0);
    expect(rankingRebuilds()).toBe(0);
    expect(harness.events).not.toContain("statistics.competition-stats-rebuilt");
  });

  it("still updates aggregates, standings and rankings when one result is approved then voided", async () => {
    const result = officialResult({
      players: [player({ externalPlayerId: "scorer", goals: 2 })],
    });
    const harness = makeHarness({
      results: [result],
      resolutions: { scorer: matched("profile-1") },
      encounters: [defaultEncounter(result)],
    });

    expect((await harness.project.execute({ officialResultId: result.id })).isOk()).toBe(true);
    expect(
      await harness.competitionStats.findByPlayerAndCompetition("profile-1", competitionId),
    ).toMatchObject({ matchesPlayed: 1, totals: { goals: 2 } });
    expect(
      (await harness.standings.findByCompetition(competitionId))?.tables[0]?.rows.find(
        (row) => row.teamId === asTeamId("home-team"),
      ),
    ).toMatchObject({ played: 1, points: 3 });
    expect(
      await harness.rankings.findByCompetitionAndKind(
        competitionId,
        asOrganizationId("organization-1"),
        "scorer",
      ),
    ).toMatchObject({
      rows: [expect.objectContaining({ playerProfileId: "profile-1", value: 2 })],
    });

    harness.byId.set(result.id, { ...result, status: "voided" });
    expect((await harness.project.execute({ officialResultId: result.id })).isOk()).toBe(true);

    expect(
      await harness.competitionStats.findByPlayerAndCompetition("profile-1", competitionId),
    ).toBeNull();
    expect(await harness.standings.findByCompetition(competitionId)).toBeNull();
    expect(await harness.rankings.listByCompetition(competitionId)).toEqual([]);
    expect(harness.events.filter((event) => event === "statistics.rankings-updated")).toHaveLength(
      2,
    );
  });
});

function makeRebuild(
  harness: ReturnType<typeof makeHarness>,
  overrides: Partial<RebuildCompetitionStatisticsDependencies> = {},
) {
  let rankingRuns = 0;
  const rebuild = new RebuildCompetitionStatisticsUseCase({
    officialResults: harness.officialResults,
    identities: harness.identities,
    contributions: harness.contributions,
    competitionStats: harness.competitionStats,
    personalStats: harness.personalStats,
    teamContributions: harness.teamContributions,
    teamCompetitionStats: harness.teamCompetitionStats,
    standings: harness.standings,
    matchRules: harness.matchRules,
    pointDeductions: harness.pointDeductions,
    standingStructure: harness.standingStructure,
    encounterReader: harness.encounterReader,
    rebuildRankings: {
      execute(input) {
        rankingRuns += 1;
        return harness.rebuildRankings.execute(input);
      },
    },
    eventPublisher: harness.eventPublisher,
    transaction: harness.transaction,
    clock: harness.clock,
    ...overrides,
  });
  return { rebuild, rankingRebuilds: () => rankingRuns };
}

function statisticsState(
  harness: ReturnType<typeof makeHarness>,
  competitionId: OfficialResult["competitionId"],
) {
  const byId = <Row extends { readonly id: string }>(rows: Iterable<Row>) =>
    [...rows].sort((left, right) => left.id.localeCompare(right.id));
  return {
    players: byId(harness.contributions.rows.values()),
    teams: byId(harness.teamContributions.rows.values()),
    competitionStats: Object.fromEntries(harness.competitionStats.rows),
    personalStats: Object.fromEntries(harness.personalStats.rows),
    teamCompetitionStats: Object.fromEntries(harness.teamCompetitionStats.rows),
    standings: harness.standings.rows.get(competitionId) ?? null,
    rankings: Object.fromEntries(harness.rankings.rows),
  };
}

function defaultEncounter(result: OfficialResult): EncounterScheduleSnapshot {
  return {
    encounterId: result.encounterId,
    organizationId: result.organizationId,
    competitionId: result.competitionId,
    stageId: asEncounterStageId("stage-1"),
    homeTeamId: asTeamId("home-team"),
    awayTeamId: asTeamId("away-team"),
    scheduledStartAt: new Date("2026-08-10T19:00:00.000Z"),
    officialMatchCount: 1,
    homeExternalClubId: "club-1",
    awayExternalClubId: "club-2",
    providerKey: "ea-clubs",
    acceptsProviderMatches: true,
  };
}

function officialResult(
  input: {
    readonly id?: string;
    readonly encounterId?: string;
    readonly competitionId?: string;
    readonly revision?: number;
    readonly players?: OfficialResult["slots"][number]["players"];
    readonly homeGoals?: number;
    readonly awayGoals?: number;
    readonly homeExternalClubId?: string;
    readonly awayExternalClubId?: string;
    readonly occurredAt?: Date;
  } = {},
): Omit<OfficialResult, "slots"> & { readonly slots: readonly [ProviderOfficialResultSlot] } {
  return {
    id: input.id ?? "result-1",
    encounterId: asEncounterId(input.encounterId ?? "encounter-1"),
    organizationId: asOrganizationId("organization-1"),
    competitionId: asCompetitionId(input.competitionId ?? "competition-1"),
    revision: input.revision ?? 1,
    status: "approved",
    slots: [
      {
        officialSlot: 1,
        providerMatchRef: { providerKey: "ea-clubs", externalId: "provider-match-1" },
        homeExternalClubId: input.homeExternalClubId ?? "club-1",
        awayExternalClubId: input.awayExternalClubId ?? "club-2",
        homeGoals: input.homeGoals ?? 1,
        awayGoals: input.awayGoals ?? 0,
        occurredAt: input.occurredAt ?? new Date("2026-08-10T19:00:00.000Z"),
        gameEdition: "fc26",
        platform: "playstation",
        players: input.players ?? [],
      },
    ],
    approvedAt: new Date("2026-08-10T20:00:00.000Z"),
    approvedBy: asActorId("actor-1"),
  };
}

function administrativeSlot(
  officialSlot: 1 | 2,
  homeGoals: number,
  awayGoals: number,
): OfficialResult["slots"][number] {
  return {
    officialSlot,
    source: "administrative",
    homeTeamId: asTeamId("home-team"),
    awayTeamId: asTeamId("away-team"),
    homeGoals,
    awayGoals,
    occurredAt: new Date("2026-08-10T19:00:00.000Z"),
    players: [],
  };
}

function administrativeResult(input: {
  readonly homeGoals: number;
  readonly awayGoals: number;
}): OfficialResult {
  return {
    ...officialResult(),
    approvalBasis: "administrative",
    proposalId: null,
    administrativeDecision: { kind: "walkover", winningTeamId: asTeamId("home-team") },
    slots: [administrativeSlot(1, input.homeGoals, input.awayGoals)],
  };
}

function twoLegResult(input: {
  readonly id: string;
  readonly encounterId: string;
  readonly homeGoalsFirst: number;
  readonly awayGoalsFirst: number;
  readonly homeGoalsSecond: number;
  readonly awayGoalsSecond: number;
}): OfficialResult {
  const first = officialResult({
    id: input.id,
    encounterId: input.encounterId,
    homeGoals: input.homeGoalsFirst,
    awayGoals: input.awayGoalsFirst,
  });
  const firstSlot = first.slots[0];
  return {
    ...first,
    slots: [
      firstSlot,
      {
        ...firstSlot,
        officialSlot: 2,
        homeGoals: input.homeGoalsSecond,
        awayGoals: input.awayGoalsSecond,
        providerMatchRef: { providerKey: "ea-clubs", externalId: `${input.id}-leg-2` },
      },
    ],
  };
}

function player(
  input: Partial<OfficialResult["slots"][number]["players"][number]> & {
    readonly externalPlayerId: string;
  },
): OfficialResult["slots"][number]["players"][number] {
  return {
    externalPlayerId: input.externalPlayerId,
    displayName: input.displayName ?? input.externalPlayerId,
    externalClubId: input.externalClubId ?? "club-1",
    position: input.position ?? "midfielder",
    minutesPlayed: input.minutesPlayed === undefined ? 90 : input.minutesPlayed,
    goals: input.goals === undefined ? 1 : input.goals,
    assists: input.assists === undefined ? 0 : input.assists,
    shots: input.shots === undefined ? 2 : input.shots,
    passAttempts: input.passAttempts === undefined ? 20 : input.passAttempts,
    passesMade: input.passesMade === undefined ? 15 : input.passesMade,
    tackleAttempts: input.tackleAttempts === undefined ? 4 : input.tackleAttempts,
    tacklesMade: input.tacklesMade === undefined ? 2 : input.tacklesMade,
    saves: input.saves === undefined ? 0 : input.saves,
    yellowCards: input.yellowCards === undefined ? 0 : input.yellowCards,
    redCards: input.redCards === undefined ? 0 : input.redCards,
    isMvp: input.isMvp === undefined ? false : input.isMvp,
    rating: input.rating === undefined ? 8 : input.rating,
  };
}

/** The harness has no fixture, so every result lands in one competition-wide table. */
function flatStandings(snapshot: CompetitionStandingSnapshot | null) {
  return snapshot && { ...snapshot, rows: snapshot.tables.flatMap((table) => table.rows) };
}
