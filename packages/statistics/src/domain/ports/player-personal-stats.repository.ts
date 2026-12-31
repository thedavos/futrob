import type { PlayerPersonalStats } from "../entities/player-personal-stats.ts";

export interface PlayerPersonalStatsRepository {
  /** Several players' rows in one write (#403). */
  upsertMany(stats: readonly PlayerPersonalStats[]): Promise<void>;
  findByPlayerProfile(playerProfileId: string): Promise<PlayerPersonalStats | null>;
  /**
   * Holds these players' rows until the transaction ends. A personal row adds up every
   * competition, so its writer must hold it before reading the contributions it adds up: two
   * competitions approving at once would otherwise each store a total without the other.
   */
  lockPlayers(playerProfileIds: readonly string[]): Promise<void>;
  /** A player without official contributions in any competition has no row (#359). */
  deleteByPlayerProfiles(playerProfileIds: readonly string[]): Promise<void>;
}
