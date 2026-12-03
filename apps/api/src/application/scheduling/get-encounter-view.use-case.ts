import {
  encounterStartOf,
  officialMatchSchedules,
  type EncounterScheduleSnapshot,
  type OfficialMatch,
  type OfficialMatchSchedule,
} from "@futrob/scheduling";
import {
  officialSlotSource,
  type AdministrativeDecision,
  type OfficialResult,
  type OfficialResultSlotSource,
} from "@futrob/results";
import type { EncounterId } from "@futrob/shared-kernel";
import {
  summarizeEncounter,
  type EncounterSummary,
  type EncounterSummaryDependencies,
} from "./encounter-summary.ts";
import {
  officialEncounterScore,
  type OfficialResultScoreSource,
  type OrientedEncounterScore,
} from "./official-encounter-scores.ts";

export type EncounterView = EncounterSummary & {
  readonly officialMatches: readonly OfficialMatchSchedule[];
  readonly score: readonly OrientedEncounterScore[] | null;
  /** The active approved OfficialResult, even when its score cannot be attributed. */
  readonly approvedResultId: string | null;
  /** When the official selection last changed, as persisted; null before the first proposal. */
  readonly officialStateAt: Date | null;
  /** Set when the approved result was recorded administratively (#356). */
  readonly administrativeDecision: AdministrativeDecision | null;
  /** Source of each approved slot in slot order; empty when not official. */
  readonly officialSlotSources: readonly OfficialResultSlotSource[];
};

/** The active approved revision; its id stays readable even when its score is not. */
export type ApprovedResultSource = OfficialResultScoreSource &
  Pick<OfficialResult, "administrativeDecision"> & { readonly id: string };

export type GetEncounterViewDependencies = EncounterSummaryDependencies & {
  readonly officialMatches: {
    listByEncounter(
      encounterId: EncounterId,
    ): Promise<readonly Pick<OfficialMatch, "slot" | "scheduledStartAt">[]>;
  };
  /** Both on one committed state, so a void never pairs the old result with its own time. */
  readonly officialState: {
    readByEncounter(encounterId: EncounterId): Promise<{
      readonly approvedResult: ApprovedResultSource | null;
      readonly selectionUpdatedAt: Date | null;
    }>;
  };
};

/** Callers authorize `encounters.read` on the snapshot scope before reading the view. */
export class GetEncounterViewUseCase {
  constructor(private readonly deps: GetEncounterViewDependencies) {}

  async execute(snapshot: EncounterScheduleSnapshot): Promise<EncounterView | null> {
    const [summary, matches, { approvedResult, selectionUpdatedAt }] = await Promise.all([
      summarizeEncounter(this.deps, snapshot),
      this.deps.officialMatches.listByEncounter(snapshot.encounterId),
      this.deps.officialState.readByEncounter(snapshot.encounterId),
    ]);
    if (!summary) return null;
    const officialMatches = officialMatchSchedules(snapshot, matches);
    const approved = approvedResult?.status === "approved" ? approvedResult : null;
    return {
      ...summary,
      scheduledStartAt: encounterStartOf(officialMatches) ?? snapshot.scheduledStartAt,
      officialMatches,
      score: officialEncounterScore(snapshot, approvedResult),
      approvedResultId: approved?.id ?? null,
      officialStateAt: selectionUpdatedAt,
      administrativeDecision: approved?.administrativeDecision ?? null,
      officialSlotSources: approved
        ? [...approved.slots]
            .sort((a, b) => a.officialSlot - b.officialSlot)
            .map(officialSlotSource)
        : [],
    };
  }
}
