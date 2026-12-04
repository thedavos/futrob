import type { TeamId } from "@futrob/shared-kernel";
import type { OfficialResultSlotSnapshot } from "../entities/official-result.ts";

/** Goals of one official slot oriented to the Encounter's home and away Teams. */
export interface EncounterOrientedSlotScore {
  readonly officialSlot: 1 | 2;
  readonly homeGoals: number;
  readonly awayGoals: number;
}

/**
 * Orients an approved slot to the Encounter by the Teams frozen on it at approval, or null
 * when its sides are not the Encounter's Teams. A provider match may list the Encounter's
 * away club as its home side; an administrative slot is already oriented.
 */
export function encounterOrientedScore(
  slot: Pick<
    OfficialResultSlotSnapshot,
    "officialSlot" | "homeTeamId" | "awayTeamId" | "homeGoals" | "awayGoals"
  >,
  encounter: { readonly homeTeamId: TeamId; readonly awayTeamId: TeamId },
): EncounterOrientedSlotScore | null {
  const { homeTeamId, awayTeamId } = slot;
  if (homeTeamId === encounter.homeTeamId || awayTeamId === encounter.awayTeamId) {
    return {
      officialSlot: slot.officialSlot,
      homeGoals: slot.homeGoals,
      awayGoals: slot.awayGoals,
    };
  }
  if (homeTeamId === encounter.awayTeamId || awayTeamId === encounter.homeTeamId) {
    return {
      officialSlot: slot.officialSlot,
      homeGoals: slot.awayGoals,
      awayGoals: slot.homeGoals,
    };
  }
  return null;
}
