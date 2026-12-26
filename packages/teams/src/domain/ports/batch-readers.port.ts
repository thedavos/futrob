import type { ActorId, CompetitionId, OrganizationId, TeamId } from "@futrob/shared-kernel";
import type { CompetitionRosterMembership } from "../entities/competition-roster-membership.ts";
import type { CompetitionRosterState } from "../entities/competition-roster-state.ts";
import type { GamePlatform, PlayerGameAccount } from "../entities/player-game-account.ts";
import type { PlayerProfile } from "../entities/player-profile.ts";

/**
 * Batched reads for hot paths, such as those that run under a competition lock (#403): one
 * statement for many rows instead of one per Team, player or account. Each answer holds exactly
 * the rows the matching single-row reads would return; order is not meaningful unless stated.
 */
export interface CompetitionRosterBatchReader {
  /** Every roster membership of these competitions, whatever its Team or organization. */
  listByCompetitions(
    competitionIds: readonly CompetitionId[],
  ): Promise<readonly CompetitionRosterMembership[]>;
  /** Roster sizes in one competition. A Team without members has no entry. */
  countByTeams(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
    teamIds: readonly TeamId[],
  ): Promise<ReadonlyMap<TeamId, number>>;
}

export interface CompetitionRosterStateBatchReader {
  /** Stored states in one competition. A Team whose roster was never closed may have no entry. */
  findByTeams(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
    teamIds: readonly TeamId[],
  ): Promise<ReadonlyMap<TeamId, CompetitionRosterState>>;
}

export interface PlayerGameAccountBatchReader {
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
  /** Every account of these profiles, oldest first. */
  listByProfiles(playerProfileIds: readonly string[]): Promise<readonly PlayerGameAccount[]>;
}

export interface PlayerProfileBatchReader {
  findByIds(playerProfileIds: readonly string[]): Promise<readonly PlayerProfile[]>;
  /** An actor without a profile has no entry. */
  findByActors(actorIds: readonly ActorId[]): Promise<readonly PlayerProfile[]>;
}
