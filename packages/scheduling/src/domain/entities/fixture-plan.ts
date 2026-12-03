import type {
  Brand,
  CompetitionId,
  EncounterId,
  OfficialMatchSlotId,
  OrganizationId,
  TeamId,
} from "@futrob/shared-kernel";

export type FixtureFormat = "league" | "knockout" | "groups-knockout" | "league-playoffs" | "swiss";
export type FixturePlanStatus = "active" | "superseded";
export type FixtureStageId = Brand<string, "FixtureStageId">;
export type FixtureRoundId = Brand<string, "FixtureRoundId">;
export type SeriesResolutionMode = "independent_matches" | "aggregate_score";

export interface FixtureSeries {
  readonly id: string;
  readonly resolutionMode: SeriesResolutionMode;
  readonly officialMatches: readonly {
    readonly id: OfficialMatchSlotId;
    readonly slot: 1 | 2;
  }[];
}

/** A slot whose Team is decided by an earlier Encounter or ranking. */
export type FixturePlaceholderSlot =
  | { readonly kind: "winner"; readonly encounterId: EncounterId }
  | {
      readonly kind: "group-rank";
      readonly stageId: FixtureStageId;
      readonly groupId: string;
      readonly rank: number;
    }
  | {
      readonly kind: "stage-rank";
      readonly stageId: FixtureStageId;
      readonly rank: number;
    };

/** Teams level on every modeled criterion for one advanced slot, sorted by id (DEC-017). */
export interface FixtureTie {
  readonly candidateTeamIds: readonly TeamId[];
}

/**
 * A placeholder as the fixture stores it. `pendingTie` marks a final source that left the slot
 * tied: the organizer picks one of its candidates (#357).
 */
export type FixturePendingPlaceholderSlot = FixturePlaceholderSlot & {
  readonly pendingTie?: FixtureTie;
};

export type FixtureParticipantSlot =
  | {
      readonly kind: "team";
      readonly teamId: TeamId;
      /** Placeholder this Team was advanced into; restored when the advance is reverted. */
      readonly advancedFrom?: FixturePlaceholderSlot;
      /**
       * The organizer chose this Team among the tied ones. It holds while the source stays tied
       * between exactly these Teams; any other outcome restores the placeholder.
       */
      readonly tieBreak?: FixtureTie;
    }
  | { readonly kind: "bye" }
  | FixturePendingPlaceholderSlot;

export interface FixtureEncounter {
  readonly id: EncounterId;
  readonly stageId: FixtureStageId;
  readonly roundId: FixtureRoundId;
  readonly order: number;
  readonly groupId?: string;
  readonly home: FixtureParticipantSlot;
  readonly away: FixtureParticipantSlot;
  readonly scheduledStartAt: Date;
  readonly officialMatchCount: 1 | 2;
  readonly series: FixtureSeries | null;
  /** Organizer closed it unplayed: it settles its round and counts as met, but scores nothing. */
  readonly closedWithoutResult?: true;
}

export interface FixtureRound {
  readonly id: FixtureRoundId;
  readonly stageId: FixtureStageId;
  readonly number: number;
  readonly scheduledStartAt: Date;
  readonly encounters: readonly FixtureEncounter[];
}

export interface FixtureStage {
  readonly id: FixtureStageId;
  readonly kind: "league" | "groups" | "knockout" | "playoffs" | "swiss";
  readonly order: number;
  readonly rounds: readonly FixtureRound[];
}

export interface FixturePlan {
  readonly id: string;
  readonly revision: number;
  readonly status: FixturePlanStatus;
  readonly generationKey: string;
  readonly generationFingerprint: string;
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
  readonly rulesVersion: number;
  readonly generationVersion: number;
  readonly format: FixtureFormat;
  readonly timeZone: string;
  readonly homeAndAway: boolean;
  readonly seed: readonly TeamId[];
  readonly withdrawnTeamIds?: readonly TeamId[];
  readonly stages: readonly FixtureStage[];
}

export interface FixtureGenerationSpec {
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
  readonly generationVersion: number;
  readonly rulesVersion: number;
  readonly format: FixtureFormat;
  readonly timeZone: string;
  readonly startsAt: Date;
  readonly roundIntervalDays: number;
  readonly officialMatchCounts: {
    readonly regular: 1 | 2;
    readonly knockout: 1 | 2;
  };
  readonly resolutionModes: {
    readonly regular: SeriesResolutionMode;
    readonly knockout: SeriesResolutionMode;
  };
  readonly seed: readonly TeamId[];
  readonly homeAndAway: boolean;
  readonly groups?: {
    readonly count: number;
    readonly qualifiersPerGroup: number;
  };
  readonly playoffs?: {
    readonly teamCount: number;
  };
  readonly swiss?: {
    readonly rounds: number;
  };
}

export function asFixtureStageId(value: string): FixtureStageId {
  // SAFETY: Compile-time brand marker; fixture stage ids are domain-owned strings at generation time.
  return value as FixtureStageId;
}

export function asFixtureRoundId(value: string): FixtureRoundId {
  // SAFETY: Compile-time brand marker; fixture round ids are domain-owned strings at generation time.
  return value as FixtureRoundId;
}
