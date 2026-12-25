import type { CompetitionId, OrganizationId, TeamId } from "@futrob/shared-kernel";
import type { CompetitionStandingStructure } from "./competition-standing-structure-reader.port.ts";

export interface CompetitionSwissProgress {
  readonly roundsTotal: number;
  readonly roundsCompleted: number;
  /** Round still waiting for results; null when none is open. */
  readonly currentRound: number | null;
  /** Every remaining round is settled. */
  readonly isFinal: boolean;
}

export interface CompetitionSwissStandingContext extends CompetitionSwissProgress {
  readonly seed: readonly TeamId[];
  /** Rivals in encounters with an approved official result, one entry per encounter. */
  readonly opponentsByTeam: ReadonlyMap<TeamId, readonly TeamId[]>;
  readonly byesByTeam: ReadonlyMap<TeamId, number>;
  readonly withdrawnTeamIds: readonly TeamId[];
  readonly pointsPerBye: number;
}

/** What reading the standings needs from the current fixture, both parts from the same plan. */
export interface CompetitionStandingContext {
  /** Null when the competition has no active fixture. */
  readonly structure: CompetitionStandingStructure | null;
  /** Null unless the current fixture is Swiss. */
  readonly swiss: CompetitionSwissStandingContext | null;
}

export interface CompetitionStandingContextReaderPort {
  find(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
  ): Promise<CompetitionStandingContext>;
}
