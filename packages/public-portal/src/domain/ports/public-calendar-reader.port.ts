import type { TeamId } from "@futrob/shared-kernel";
import type {
  PublicMatchScore,
  PublicResultOrigin,
  PublicStandingStageKind,
  PublicBracketStageKind,
} from "../entities/public-competition.ts";
import type { PublicCompetitionScope } from "./published-competition-reader.port.ts";

/** One scheduled Encounter whose two sides are already known teams. */
export interface PublicCalendarSourceEntry {
  readonly roundRef?: string;
  readonly stageKind?: PublicStandingStageKind | PublicBracketStageKind;
  /** Only requested by distribution reads. The revision stays inside the API. */
  readonly share?: {
    readonly ref: string;
    readonly revision: number;
    readonly stageKind: PublicStandingStageKind | PublicBracketStageKind;
  };
  /** Only paired fixtures without any recorded result are candidates. */
  readonly fixture?: {
    readonly ref: string;
    readonly stageKind: PublicStandingStageKind | PublicBracketStageKind;
  };
  readonly roundNumber: number;
  readonly scheduledStartAt: Date;
  readonly homeTeamId: TeamId;
  readonly awayTeamId: TeamId;
  /**
   * Goals of the approved OfficialResult in slot order, home-oriented; null while none is
   * approved. Nothing else of the result reaches this port.
   */
  readonly officialScore: readonly PublicMatchScore[] | null;
  /** Kind of the approved result when an organizer recorded it administratively (#356). */
  readonly resultOrigin?: PublicResultOrigin | null;
}

export interface PublicCalendarReaderPort {
  list(
    scope: PublicCompetitionScope,
    options?: { readonly share: boolean; readonly fixtures?: boolean },
  ): Promise<readonly PublicCalendarSourceEntry[]>;
}
