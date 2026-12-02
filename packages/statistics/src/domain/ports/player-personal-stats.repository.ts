import type { PlayerPersonalStats } from "../entities/player-personal-stats.ts";

export interface PlayerPersonalStatsRepository {
  upsert(stats: PlayerPersonalStats): Promise<void>;
  findByPlayerProfile(playerProfileId: string): Promise<PlayerPersonalStats | null>;
  /** A player without official contributions in any competition has no row (#359). */
  deleteByPlayerProfile(playerProfileId: string): Promise<void>;
}
