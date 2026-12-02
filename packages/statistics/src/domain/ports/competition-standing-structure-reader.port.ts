import type { CompetitionId, EncounterId, OrganizationId, TeamId } from "@futrob/shared-kernel";
import type { CompetitionStandingStageKind } from "../entities/competition-standing-snapshot.ts";

/** One table the current fixture ranks: a league or Swiss stage, or one group of a groups stage. */
export interface CompetitionStandingTableStructure {
  readonly stageId: string;
  readonly stageKind: CompetitionStandingStageKind;
  readonly stageOrder: number;
  readonly groupId: string | null;
  readonly groupLabel: string | null;
  /** Teams placed in this table by the fixture; deductions land on their rows. */
  readonly teamIds: readonly TeamId[];
  /** Encounters whose official results score in this table. */
  readonly encounterIds: readonly EncounterId[];
  /** Places a later stage draws from this table; null when nothing qualifies from it. */
  readonly qualifyingSpots: number | null;
}

export interface CompetitionStandingStructure {
  /**
   * In stage order, then group order. Knockout and playoffs stages have no table: their
   * results feed the bracket and Team or player statistics, never a table.
   */
  readonly tables: readonly CompetitionStandingTableStructure[];
}

export interface CompetitionStandingStructureReaderPort {
  /** Null when the competition has no active fixture. */
  find(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
  ): Promise<CompetitionStandingStructure | null>;
}
