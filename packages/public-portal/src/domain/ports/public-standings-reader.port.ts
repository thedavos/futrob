import type { TeamId } from "@futrob/shared-kernel";
import type {
  PublicStandingFormResult,
  PublicStandingStageKind,
  PublicSwissProgress,
} from "../entities/public-competition.ts";
import type { PublicCompetitionScope } from "./published-competition-reader.port.ts";

export interface PublicStandingsSourceRow {
  readonly position: number;
  readonly teamId: TeamId;
  readonly played: number;
  readonly wins: number;
  readonly draws: number;
  readonly losses: number;
  readonly goalsFor: number;
  readonly goalsAgainst: number;
  readonly goalDifference: number;
  /** Net of `pointsDeducted`. */
  readonly points: number;
  /** Points active sanctions took away; 0 on a row stored before deductions existed. */
  readonly pointsDeducted: number;
  readonly form: readonly PublicStandingFormResult[];
  readonly swiss?: {
    readonly buchholz: number;
    readonly byes: number;
    readonly withdrawn: boolean;
  };
}

export interface PublicStandingsSourceTable {
  /** Opaque, scoped reference from a stored official projection, never a raw stage id. */
  readonly ref?: string;
  readonly stageKind: PublicStandingStageKind | null;
  readonly groupLabel: string | null;
  /** Places a later stage draws from this table, read from the active fixture. */
  readonly qualifyingSpots: number | null;
  readonly rows: readonly PublicStandingsSourceRow[];
}

export interface PublicStandingsSource {
  readonly tables: readonly PublicStandingsSourceTable[];
  readonly swiss: PublicSwissProgress | null;
  readonly updatedAt: Date;
}

export interface PublicStandingsReaderPort {
  /** The official tables, or null while there is no table yet. */
  read(scope: PublicCompetitionScope): Promise<PublicStandingsSource | null>;
}
