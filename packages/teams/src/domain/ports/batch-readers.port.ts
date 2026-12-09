import type { CompetitionId } from "@futrob/shared-kernel";
import type { CompetitionRosterMembership } from "../entities/competition-roster-membership.ts";
import type { GamePlatform, PlayerGameAccount } from "../entities/player-game-account.ts";
import type { PlayerProfile } from "../entities/player-profile.ts";

/**
 * Batched reads for hot paths that run under a competition lock (#403): one statement for many
 * rows instead of one per Team, player or account. Each answer holds exactly the rows the
 * matching single-row reads would return; order is not meaningful.
 */
export interface CompetitionRosterBatchReader {
  /** Every roster membership of these competitions, whatever its Team or organization. */
  listByCompetitions(
    competitionIds: readonly CompetitionId[],
  ): Promise<readonly CompetitionRosterMembership[]>;
}

export interface PlayerGameAccountBatchReader {
  findByIds(ids: readonly string[]): Promise<readonly PlayerGameAccount[]>;
  /**
   * Accounts on one of `platforms` and `gameEditions` whose provider id is among
   * `providerExternalPlayerIds` or whose normalized identifier is among `normalizedIdentifiers`.
   */
  findByCorrelations(input: {
    readonly platforms: readonly GamePlatform[];
    readonly gameEditions: readonly string[];
    readonly providerExternalPlayerIds: readonly string[];
    readonly normalizedIdentifiers: readonly string[];
  }): Promise<readonly PlayerGameAccount[]>;
}

export interface PlayerProfileBatchReader {
  findByIds(playerProfileIds: readonly string[]): Promise<readonly PlayerProfile[]>;
}
