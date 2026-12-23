import {
  RANKING_KINDS,
  type MatchedPlayerContributionPageQuery,
  type MatchedPlayerContributionQuery,
  type PlayerCompetitionStats,
  type PlayerCompetitionStatsRepository,
  type PlayerMatchContribution,
  type PlayerMatchContributionRepository,
  type PlayerPersonalStats,
  type PlayerPersonalStatsRepository,
  type CompetitionStandingSnapshot,
  type CompetitionStandingSnapshotRepository,
  type RankingKind,
  type RankingSnapshot,
  type RankingSnapshotRepository,
  type TeamCompetitionStats,
  type TeamCompetitionStatsRepository,
  type TeamMatchContribution,
  type TeamMatchContributionRepository,
} from "@futrob/statistics";
import type { CompetitionId, EncounterId, OrganizationId, TeamId } from "@futrob/shared-kernel";

export class InMemoryPlayerMatchContributionRepository implements PlayerMatchContributionRepository {
  private readonly rows = new Map<string, PlayerMatchContribution>();

  async saveMany(contributions: readonly PlayerMatchContribution[]): Promise<void> {
    for (const contribution of contributions) {
      const key = contributionKey(contribution);
      const existing = this.rows.get(key);
      if (existing && existing.organizationId !== contribution.organizationId) continue;
      this.rows.set(key, contribution);
    }
  }

  async deleteByOfficialResultRevision(input: {
    readonly officialResultId: string;
    readonly revision: number | "all";
  }): Promise<void> {
    for (const [key, contribution] of this.rows) {
      if (
        contribution.officialResultId === input.officialResultId &&
        (input.revision === "all" || contribution.revision === input.revision)
      ) {
        this.rows.delete(key);
      }
    }
  }

  async deleteByEncounterRevision(input: {
    readonly encounterId: EncounterId;
    readonly revision: number | "all";
  }): Promise<void> {
    for (const [key, contribution] of this.rows) {
      if (
        contribution.encounterId === input.encounterId &&
        (input.revision === "all" || contribution.revision === input.revision)
      ) {
        this.rows.delete(key);
      }
    }
  }

  async deleteByCompetition(
    competitionId: CompetitionId,
    organizationId: OrganizationId,
  ): Promise<void> {
    for (const [key, contribution] of this.rows) {
      if (
        contribution.competitionId === competitionId &&
        contribution.organizationId === organizationId
      ) {
        this.rows.delete(key);
      }
    }
  }

  async listByPlayerProfile(playerProfileId: string): Promise<PlayerMatchContribution[]> {
    return [...this.rows.values()].filter(
      (contribution) => contribution.playerProfileId === playerProfileId,
    );
  }

  async listByPlayerProfiles(
    playerProfileIds: readonly string[],
  ): Promise<PlayerMatchContribution[]> {
    const wanted = new Set(playerProfileIds);
    return [...this.rows.values()].filter(
      (contribution) =>
        contribution.playerProfileId !== null && wanted.has(contribution.playerProfileId),
    );
  }

  async listByOfficialResult(officialResultId: string): Promise<PlayerMatchContribution[]> {
    return [...this.rows.values()].filter(
      (contribution) => contribution.officialResultId === officialResultId,
    );
  }

  async listByEncounter(encounterId: EncounterId): Promise<PlayerMatchContribution[]> {
    return [...this.rows.values()].filter(
      (contribution) => contribution.encounterId === encounterId,
    );
  }

  async listByCompetition(
    competitionId: CompetitionId,
    organizationId: OrganizationId,
  ): Promise<PlayerMatchContribution[]> {
    return [...this.rows.values()].filter(
      (contribution) =>
        contribution.competitionId === competitionId &&
        contribution.organizationId === organizationId,
    );
  }

  async listMatched(input: MatchedPlayerContributionQuery): Promise<PlayerMatchContribution[]> {
    return [...this.rows.values()].filter((contribution) =>
      matchesContribution(contribution, input),
    );
  }

  async listMatchedPage(input: MatchedPlayerContributionPageQuery): Promise<{
    readonly items: PlayerMatchContribution[];
    readonly nextCursor: string | null;
  }> {
    const items = (await this.listMatched(input))
      .filter((contribution) => input.cursor === undefined || contribution.id > input.cursor)
      .sort((left, right) => left.id.localeCompare(right.id))
      .slice(0, input.limit);

    return {
      items,
      nextCursor: items.length === input.limit ? (items.at(-1)?.id ?? null) : null,
    };
  }
}

export class InMemoryPlayerCompetitionStatsRepository implements PlayerCompetitionStatsRepository {
  private readonly rows = new Map<string, PlayerCompetitionStats>();

  async upsert(stats: PlayerCompetitionStats): Promise<void> {
    const key = competitionStatsKey(stats.playerProfileId, stats.competitionId);
    const existing = this.rows.get(key);
    if (existing && existing.organizationId !== stats.organizationId) return;
    this.rows.set(key, stats);
  }

  async upsertMany(stats: readonly PlayerCompetitionStats[]): Promise<void> {
    for (const row of stats) await this.upsert(row);
  }

  async deleteByPlayersAndCompetition(
    playerProfileIds: readonly string[],
    competitionId: CompetitionId,
    organizationId: OrganizationId,
  ): Promise<void> {
    for (const playerProfileId of playerProfileIds) {
      const key = competitionStatsKey(playerProfileId, competitionId);
      const existing = this.rows.get(key);
      if (existing && existing.organizationId === organizationId) {
        this.rows.delete(key);
      }
    }
  }

  async findByPlayerAndCompetition(
    playerProfileId: string,
    competitionId: CompetitionId,
  ): Promise<PlayerCompetitionStats | null> {
    return this.rows.get(competitionStatsKey(playerProfileId, competitionId)) ?? null;
  }

  async listByPlayer(playerProfileId: string): Promise<PlayerCompetitionStats[]> {
    return [...this.rows.values()].filter((stats) => stats.playerProfileId === playerProfileId);
  }
  async deleteByPlayerAndCompetition(
    playerProfileId: string,
    competitionId: CompetitionId,
    organizationId: OrganizationId,
  ): Promise<void> {
    await this.deleteByPlayersAndCompetition([playerProfileId], competitionId, organizationId);
  }

  async deleteByCompetition(
    competitionId: CompetitionId,
    organizationId: OrganizationId,
  ): Promise<void> {
    for (const [key, stats] of this.rows) {
      if (stats.competitionId === competitionId && stats.organizationId === organizationId) {
        this.rows.delete(key);
      }
    }
  }
}

export class InMemoryPlayerPersonalStatsRepository implements PlayerPersonalStatsRepository {
  private readonly rows = new Map<string, PlayerPersonalStats>();

  async upsert(stats: PlayerPersonalStats): Promise<void> {
    this.rows.set(stats.playerProfileId, stats);
  }

  async upsertMany(stats: readonly PlayerPersonalStats[]): Promise<void> {
    for (const row of stats) this.rows.set(row.playerProfileId, row);
  }

  async deleteByPlayerProfiles(playerProfileIds: readonly string[]): Promise<void> {
    for (const playerProfileId of playerProfileIds) this.rows.delete(playerProfileId);
  }

  async findByPlayerProfile(playerProfileId: string): Promise<PlayerPersonalStats | null> {
    return this.rows.get(playerProfileId) ?? null;
  }
  async deleteByPlayerProfile(playerProfileId: string): Promise<void> {
    this.rows.delete(playerProfileId);
  }
}

export class InMemoryTeamMatchContributionRepository implements TeamMatchContributionRepository {
  private readonly rows = new Map<string, TeamMatchContribution>();

  async saveMany(contributions: readonly TeamMatchContribution[]): Promise<void> {
    for (const contribution of contributions) {
      const existing = this.rows.get(contribution.id);
      if (existing && existing.organizationId !== contribution.organizationId) continue;
      this.rows.set(contribution.id, contribution);
    }
  }

  async deleteByEncounterRevision(input: {
    readonly encounterId: EncounterId;
    readonly revision: number | "all";
  }): Promise<void> {
    for (const [key, contribution] of this.rows) {
      if (
        contribution.encounterId === input.encounterId &&
        (input.revision === "all" || contribution.revision === input.revision)
      ) {
        this.rows.delete(key);
      }
    }
  }

  async deleteByCompetition(
    competitionId: CompetitionId,
    organizationId: OrganizationId,
  ): Promise<void> {
    for (const [key, contribution] of this.rows) {
      if (
        contribution.competitionId === competitionId &&
        contribution.organizationId === organizationId
      ) {
        this.rows.delete(key);
      }
    }
  }

  async listByTeam(teamId: TeamId): Promise<TeamMatchContribution[]> {
    return [...this.rows.values()].filter((contribution) => contribution.teamId === teamId);
  }

  async listByEncounter(encounterId: EncounterId): Promise<TeamMatchContribution[]> {
    return [...this.rows.values()].filter(
      (contribution) => contribution.encounterId === encounterId,
    );
  }

  async listByCompetition(
    competitionId: CompetitionId,
    organizationId: OrganizationId,
  ): Promise<TeamMatchContribution[]> {
    return [...this.rows.values()].filter(
      (contribution) =>
        contribution.competitionId === competitionId &&
        contribution.organizationId === organizationId,
    );
  }
}

export class InMemoryTeamCompetitionStatsRepository implements TeamCompetitionStatsRepository {
  private readonly rows = new Map<string, TeamCompetitionStats>();

  async upsert(stats: TeamCompetitionStats): Promise<void> {
    const key = `${stats.teamId}:${stats.competitionId}`;
    const existing = this.rows.get(key);
    if (existing && existing.organizationId !== stats.organizationId) return;
    this.rows.set(key, stats);
  }

  async findByTeamAndCompetition(
    teamId: TeamId,
    competitionId: CompetitionId,
    organizationId: OrganizationId,
  ): Promise<TeamCompetitionStats | null> {
    const row = this.rows.get(`${teamId}:${competitionId}`) ?? null;
    return row && row.organizationId === organizationId ? row : null;
  }

  async listByCompetition(
    competitionId: CompetitionId,
    organizationId: OrganizationId,
  ): Promise<TeamCompetitionStats[]> {
    return [...this.rows.values()].filter(
      (stats) => stats.competitionId === competitionId && stats.organizationId === organizationId,
    );
  }

  async deleteByTeamAndCompetition(
    teamId: TeamId,
    competitionId: CompetitionId,
    organizationId: OrganizationId,
  ): Promise<void> {
    const key = `${teamId}:${competitionId}`;
    const existing = this.rows.get(key);
    if (existing && existing.organizationId === organizationId) {
      this.rows.delete(key);
    }
  }

  async deleteByCompetition(
    competitionId: CompetitionId,
    organizationId: OrganizationId,
  ): Promise<void> {
    for (const [key, stats] of this.rows) {
      if (stats.competitionId === competitionId && stats.organizationId === organizationId) {
        this.rows.delete(key);
      }
    }
  }
}

export class InMemoryCompetitionStandingSnapshotRepository implements CompetitionStandingSnapshotRepository {
  private readonly rows = new Map<string, CompetitionStandingSnapshot>();

  async upsert(snapshot: CompetitionStandingSnapshot): Promise<void> {
    const existing = this.rows.get(snapshot.competitionId);
    if (existing && existing.organizationId !== snapshot.organizationId) return;
    this.rows.set(snapshot.competitionId, snapshot);
  }

  async findByCompetition(
    competitionId: CompetitionId,
    organizationId: OrganizationId,
  ): Promise<CompetitionStandingSnapshot | null> {
    const row = this.rows.get(competitionId) ?? null;
    return row && row.organizationId === organizationId ? row : null;
  }

  async deleteByCompetition(
    competitionId: CompetitionId,
    organizationId: OrganizationId,
  ): Promise<void> {
    const existing = this.rows.get(competitionId);
    if (existing && existing.organizationId === organizationId) {
      this.rows.delete(competitionId);
    }
  }
}

export class InMemoryRankingSnapshotRepository implements RankingSnapshotRepository {
  private readonly rows = new Map<string, RankingSnapshot>();

  async replaceForCompetition(
    competitionId: CompetitionId,
    organizationId: OrganizationId,
    snapshots: readonly RankingSnapshot[],
  ): Promise<void> {
    const scoped = snapshots.filter(
      (snapshot) =>
        snapshot.competitionId === competitionId && snapshot.organizationId === organizationId,
    );
    await this.deleteByCompetition(competitionId, organizationId);
    for (const snapshot of scoped) {
      const key = rankingKey(snapshot.competitionId, snapshot.kind);
      if (this.rows.has(key)) continue;
      this.rows.set(key, snapshot);
    }
  }

  async listByCompetition(
    competitionId: CompetitionId,
    organizationId: OrganizationId,
  ): Promise<RankingSnapshot[]> {
    return [...this.rows.values()]
      .filter(
        (snapshot) =>
          snapshot.competitionId === competitionId && snapshot.organizationId === organizationId,
      )
      .sort((left, right) => RANKING_KINDS.indexOf(left.kind) - RANKING_KINDS.indexOf(right.kind));
  }

  async findByCompetitionAndKind(
    competitionId: CompetitionId,
    organizationId: OrganizationId,
    kind: RankingKind,
  ): Promise<RankingSnapshot | null> {
    const row = this.rows.get(rankingKey(competitionId, kind)) ?? null;
    return row && row.organizationId === organizationId ? row : null;
  }

  async deleteByCompetition(
    competitionId: CompetitionId,
    organizationId: OrganizationId,
  ): Promise<void> {
    for (const [key, snapshot] of this.rows) {
      if (snapshot.competitionId === competitionId && snapshot.organizationId === organizationId) {
        this.rows.delete(key);
      }
    }
  }
}

function contributionKey(contribution: PlayerMatchContribution): string {
  return [
    contribution.officialResultId,
    contribution.revision,
    contribution.officialSlot,
    contribution.externalPlayerId,
  ].join(":");
}

function competitionStatsKey(playerProfileId: string, competitionId: CompetitionId): string {
  return `${playerProfileId}:${competitionId}`;
}

function rankingKey(competitionId: CompetitionId, kind: RankingKind): string {
  return `${competitionId}:${kind}`;
}

function matchesContribution(
  contribution: PlayerMatchContribution,
  input: MatchedPlayerContributionQuery,
): boolean {
  return (
    contribution.playerProfileId === input.playerProfileId &&
    contribution.correlationStatus === "matched" &&
    (input.competitionId === undefined || contribution.competitionId === input.competitionId) &&
    (input.teamId === undefined || contribution.teamId === input.teamId) &&
    (input.gameEdition === undefined || contribution.gameEdition === input.gameEdition) &&
    (input.platform === undefined || contribution.platform === input.platform) &&
    (input.position === undefined || contribution.position === input.position)
  );
}
