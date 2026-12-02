import type { CompetitionId } from "@futrob/shared-kernel";
import type { PlayerCompetitionStats } from "../entities/player-competition-stats.ts";

export interface PlayerCompetitionStatsRepository {
  upsert(stats: PlayerCompetitionStats): Promise<void>;
  findByPlayerAndCompetition(
    playerProfileId: string,
    competitionId: CompetitionId,
  ): Promise<PlayerCompetitionStats | null>;
  listByPlayer(playerProfileId: string): Promise<PlayerCompetitionStats[]>;
  /** A player left without official contributions in the competition has no row (#359). */
  deleteByPlayerAndCompetition(
    playerProfileId: string,
    competitionId: CompetitionId,
  ): Promise<void>;
  deleteByCompetition(competitionId: CompetitionId): Promise<void>;
}
