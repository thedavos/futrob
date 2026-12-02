import type { CompetitionId, OrganizationId, TeamId } from "@futrob/shared-kernel";

/** One table per league, group or Swiss stage; knockout and playoffs results stay out (#359). */
export const COMPETITION_STANDING_FORMULA_VERSION = "points-gd-gf-v2" as const;

/**
 * Stored before tables were split by stage and group: one table that sums every official result
 * of the competition, knockout included. Read as a single table until the snapshot is rebuilt.
 */
export const LEGACY_COMPETITION_STANDING_FORMULA_VERSION = "points-gd-gf-v1" as const;

/** Applied on read over the snapshot above; a stored snapshot never carries it (ADR-0027). */
export const COMPETITION_STANDING_SWISS_FORMULA_VERSION = "swiss-points-buchholz-gd-gf-v1" as const;

export type CompetitionStandingFormulaVersion =
  | typeof COMPETITION_STANDING_FORMULA_VERSION
  | typeof LEGACY_COMPETITION_STANDING_FORMULA_VERSION;

export const STANDING_FORM_LENGTH = 5;

export type StandingFormResult = "win" | "draw" | "loss";

/** Fixture stages that rank Teams in a table. */
export type CompetitionStandingStageKind = "league" | "groups" | "swiss";

export interface CompetitionStandingRow {
  readonly position: number;
  readonly teamId: TeamId;
  readonly played: number;
  readonly wins: number;
  readonly draws: number;
  readonly losses: number;
  readonly goalsFor: number;
  readonly goalsAgainst: number;
  readonly goalDifference: number;
  /** Match points minus `pointsDeducted`; negative when deductions exceed them. */
  readonly points: number;
  /**
   * Points taken away by active sanctions (ADR-0028). Absent on snapshots stored before
   * deductions existed, which read as 0.
   */
  readonly pointsDeducted?: number;
  /** Latest official results, oldest first, at most `STANDING_FORM_LENGTH`. */
  readonly form: readonly StandingFormResult[];
  /** Swiss only. `points` above already include the bye credit. */
  readonly swiss?: {
    readonly buchholz: number;
    readonly byes: number;
    readonly withdrawn: boolean;
  };
}

/**
 * A table of one stage, or of one group inside a groups stage. Positions restart at 1 in each
 * table. A legacy or fixture-less table has no stage: every stage field is null.
 */
export interface CompetitionStandingTable {
  readonly stageId: string | null;
  readonly stageKind: CompetitionStandingStageKind | null;
  readonly stageOrder: number;
  readonly groupId: string | null;
  /** Letter shown to people ("A", "B"…); the id is never displayed. */
  readonly groupLabel: string | null;
  readonly rows: readonly CompetitionStandingRow[];
}

export interface CompetitionStandingSnapshot {
  readonly competitionId: CompetitionId;
  readonly organizationId: OrganizationId;
  readonly formulaVersion: CompetitionStandingFormulaVersion;
  /** In stage order, then group order. */
  readonly tables: readonly CompetitionStandingTable[];
  readonly sourceRevisionMax: number;
  readonly updatedAt: Date;
}

/** A table without stage, for snapshots stored before #359 and competitions without a fixture. */
export function competitionWideStandingTable(
  rows: readonly CompetitionStandingRow[],
): CompetitionStandingTable {
  return {
    stageId: null,
    stageKind: null,
    stageOrder: 0,
    groupId: null,
    groupLabel: null,
    rows,
  };
}

/** Same table identity: same stage and group. */
export function standingTableKey(
  table: Pick<CompetitionStandingTable, "stageId" | "groupId">,
): string {
  return JSON.stringify([table.stageId, table.groupId]);
}
