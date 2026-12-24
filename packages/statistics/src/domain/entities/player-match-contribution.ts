import type { CompetitionId, EncounterId, OrganizationId, TeamId } from "@futrob/shared-kernel";

export type PlayerCorrelationStatus = "matched" | "unmatched" | "ambiguous";

/** Who observed the player's statistics: a synced provider or a person (ADR-0035). */
export type PlayerContributionSource = "provider" | "manual";

export interface PlayerMatchContribution {
  readonly id: string;
  readonly officialResultId: string;
  readonly revision: number;
  readonly encounterId: EncounterId;
  readonly competitionId: CompetitionId;
  readonly organizationId: OrganizationId;
  readonly officialSlot: 1 | 2;
  readonly playerProfileId: string | null;
  readonly gameAccountId: string | null;
  readonly teamId: TeamId | null;
  readonly correlationStatus: PlayerCorrelationStatus;
  /**
   * Absent on rows that predate manual captures; read as `provider`. A manual line names the
   * player's profile, so it has no game account and `displayName` is not a name to show.
   */
  readonly source?: PlayerContributionSource;
  readonly externalPlayerId: string;
  readonly displayName: string;
  readonly externalClubId: string;
  readonly platform: string;
  readonly gameEdition: string;
  readonly position: string | null;
  readonly minutesPlayed: number | null;
  readonly goals: number | null;
  readonly assists: number | null;
  readonly shots: number | null;
  readonly passAttempts: number | null;
  readonly passesMade: number | null;
  readonly tackleAttempts: number | null;
  readonly tacklesMade: number | null;
  readonly saves: number | null;
  readonly yellowCards: number | null;
  readonly redCards: number | null;
  readonly isMvp: boolean | null;
  readonly rating: number | null;
}
