import type { CompetitionId, EncounterId, OrganizationId, TeamId } from "@futrob/shared-kernel";

export type StandingResolutionMode = "independent_matches" | "aggregate_score";

export type TeamCorrelationStatus = "matched" | "unmatched";

export type TeamMatchSide = "home" | "away";

/**
 * `administrative`: the slot's score was decided by an operator (#356). It counts for the
 * table, the fixture and the Team's matches played, never for team metrics, the DEC-043 clock
 * or team performance.
 */
export type TeamContributionSource = "provider" | "administrative";

export interface TeamMatchContribution {
  readonly id: string;
  readonly officialResultId: string;
  readonly revision: number;
  readonly encounterId: EncounterId;
  readonly competitionId: CompetitionId;
  readonly organizationId: OrganizationId;
  readonly officialSlot: 1 | 2;
  readonly resolutionMode: StandingResolutionMode;
  readonly teamId: TeamId | null;
  readonly correlationStatus: TeamCorrelationStatus;
  readonly side: TeamMatchSide;
  /** Absent on rows that predate administrative results; read as `provider`. */
  readonly source?: TeamContributionSource;
  /** Null only for an administrative slot, which has no provider club, platform or edition. */
  readonly externalClubId: string | null;
  readonly goalsFor: number;
  readonly goalsAgainst: number;
  readonly platform: string | null;
  readonly gameEdition: string | null;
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

/** True when the contribution carries provider metrics (every row before #356). */
export function isProviderContribution(
  contribution: Pick<TeamMatchContribution, "source">,
): boolean {
  return contribution.source !== "administrative";
}

export function officialSlotKey(
  contribution: Pick<
    TeamMatchContribution,
    "officialResultId" | "revision" | "officialSlot" | "encounterId"
  >,
): string {
  return JSON.stringify([
    contribution.officialResultId,
    String(contribution.revision),
    contribution.officialSlot,
    contribution.encounterId,
  ]);
}
