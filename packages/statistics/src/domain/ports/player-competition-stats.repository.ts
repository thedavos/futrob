import type { CompetitionId, OrganizationId } from "@futrob/shared-kernel";
import type { PlayerCompetitionStats } from "../entities/player-competition-stats.ts";

export interface PlayerCompetitionStatsRepository {
  upsert(stats: PlayerCompetitionStats): Promise<void>;
  /** Several players' rows in one write (#403). */
  upsertMany(stats: readonly PlayerCompetitionStats[]): Promise<void>;
  findByPlayerAndCompetition(
    playerProfileId: string,
    competitionId: CompetitionId,
  ): Promise<PlayerCompetitionStats | null>;
  listByPlayer(playerProfileId: string): Promise<PlayerCompetitionStats[]>;
  /** A player left without official contributions in the competition has no row (#359). */
  deleteByPlayerAndCompetition(
    playerProfileId: string,
    competitionId: CompetitionId,
    organizationId: OrganizationId,
  ): Promise<void>;
  deleteByPlayersAndCompetition(
    playerProfileIds: readonly string[],
    competitionId: CompetitionId,
    organizationId: OrganizationId,
  ): Promise<void>;
  deleteByCompetition(competitionId: CompetitionId, organizationId: OrganizationId): Promise<void>;
}
