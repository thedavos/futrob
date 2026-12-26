import type {
  Brand,
  CompetitionId,
  EncounterId,
  OrganizationId,
  TeamId,
} from "@futrob/shared-kernel";

/**
 * Same brand as scheduling `FixtureStageId` (`${planId}:stage:${stageOrder}`).
 * Results does not import `@futrob/scheduling`; do not invent encounter-local ids.
 */
export type EncounterStageId = Brand<string, "FixtureStageId">;

export function asEncounterStageId(value: string): EncounterStageId {
  // SAFETY: Compile-time brand marker; adapters copy scheduling fixture stage ids.
  return value as EncounterStageId;
}

export interface OfficialMatchStart {
  readonly slot: 1 | 2;
  readonly scheduledStartAt: Date;
}

export interface EncounterScheduleSnapshot {
  readonly encounterId: EncounterId;
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
  readonly stageId: EncounterStageId;
  readonly homeTeamId: TeamId;
  readonly awayTeamId: TeamId;
  /** Earliest start among the Encounter's OfficialMatch slots. */
  readonly scheduledStartAt: Date;
  readonly officialMatchCount: 1 | 2;
  /**
   * Start of each OfficialMatch slot. A slot may move on its own, so candidates are
   * searched around every slot. Absent means every slot starts at `scheduledStartAt`.
   */
  readonly officialMatchStarts?: readonly OfficialMatchStart[];
  readonly homeExternalClubId: string | null;
  readonly awayExternalClubId: string | null;
  readonly providerKey: string | null;
  /**
   * False when the competition captures its results by hand (ADR-0035): only manual captures
   * may become its candidates, even when both clubs also play elsewhere. When true, a manual
   * capture never may.
   */
  readonly acceptsProviderMatches: boolean;
}

export interface EncounterReaderPort {
  getById(encounterId: EncounterId): Promise<EncounterScheduleSnapshot | null>;
}

/** What stays with an Encounter's own row: who plays it, and where it belongs. */
export type EncounterIdentity = Pick<
  EncounterScheduleSnapshot,
  "encounterId" | "organizationId" | "competitionId" | "stageId" | "homeTeamId" | "awayTeamId"
>;

/**
 * The narrow side of `EncounterReaderPort`, for readers that need neither slot starts, linked
 * clubs nor the result source. Any `EncounterReaderPort` satisfies it.
 */
export interface EncounterIdentityReaderPort {
  getById(encounterId: EncounterId): Promise<EncounterIdentity | null>;
}

/** Tenant, Teams and start of an Encounter, without its slots, clubs or result source. */
export type EncounterSummary = Pick<
  EncounterScheduleSnapshot,
  | "encounterId"
  | "organizationId"
  | "competitionId"
  | "homeTeamId"
  | "awayTeamId"
  | "scheduledStartAt"
>;

export interface EncounterSummaryReaderPort {
  /** In no given order; an Encounter missing or outside this competition is absent. */
  findInCompetition(input: {
    readonly organizationId: OrganizationId;
    readonly competitionId: CompetitionId;
    readonly encounterIds: readonly EncounterId[];
  }): Promise<readonly EncounterSummary[]>;
}
