import type { EncounterScheduleSnapshot } from "../ports/encounter-reader.port.ts";

export interface CandidateWindow {
  readonly from: Date;
  readonly to: Date;
}

export const CANDIDATE_WINDOW_HALF_HOURS = 6;

const HOUR_MS = 60 * 60 * 1_000;

export function candidateWindowFor(scheduledStartAt: Date): CandidateWindow {
  const halfWindowMs = CANDIDATE_WINDOW_HALF_HOURS * HOUR_MS;
  return {
    from: new Date(scheduledStartAt.getTime() - halfWindowMs),
    to: new Date(scheduledStartAt.getTime() + halfWindowMs),
  };
}

/** One window per distinct slot start, earliest first; never empty. */
export function candidateWindowsFor(
  encounter: Pick<EncounterScheduleSnapshot, "scheduledStartAt" | "officialMatchStarts">,
): readonly CandidateWindow[] {
  const starts = encounter.officialMatchStarts?.length
    ? encounter.officialMatchStarts.map((slot) => slot.scheduledStartAt.getTime())
    : [encounter.scheduledStartAt.getTime()];
  return [...new Set(starts)]
    .sort((left, right) => left - right)
    .map((start) => candidateWindowFor(new Date(start)));
}

/**
 * Where candidates are searched: the union of every slot window, with overlapping windows
 * merged so a match near two close slots is searched once and the gap between distant slots
 * is never searched.
 */
export function candidateSearchWindowsFor(
  encounter: Pick<EncounterScheduleSnapshot, "scheduledStartAt" | "officialMatchStarts">,
): readonly CandidateWindow[] {
  const merged: CandidateWindow[] = [];
  for (const window of candidateWindowsFor(encounter)) {
    const last = merged.at(-1);
    if (last && window.from.getTime() <= last.to.getTime()) {
      merged[merged.length - 1] = {
        from: last.from,
        to: new Date(Math.max(last.to.getTime(), window.to.getTime())),
      };
    } else {
      merged.push(window);
    }
  }
  return merged;
}
