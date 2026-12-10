import type { PlayerPersonalStats } from "../entities/player-personal-stats.ts";

export interface PlayerPersonalStatsRepository {
  upsert(stats: PlayerPersonalStats): Promise<void>;
  /** Several players' rows in one write (#403). */
  upsertMany(stats: readonly PlayerPersonalStats[]): Promise<void>;
  findByPlayerProfile(playerProfileId: string): Promise<PlayerPersonalStats | null>;
  /** A player without official contributions in any competition has no row (#359). */
  deleteByPlayerProfile(playerProfileId: string): Promise<void>;
  deleteByPlayerProfiles(playerProfileIds: readonly string[]): Promise<void>;
}
