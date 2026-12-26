import type { ProviderMatch } from "@futrob/game-data";
import type { OfficialSlotSelection } from "../domain/entities/official-match-selection.ts";
import { CapturedSlotMismatch } from "../domain/errors/select-official-matches.errors.ts";
import type {
  CandidateMatchScope,
  ProviderMatchReaderPort,
} from "../domain/ports/provider-match-reader.port.ts";

/** Synced matches fit any slot; a manual capture fits only its own. */
export function capturedSlotIssue(
  { officialSlot }: OfficialSlotSelection,
  match: ProviderMatch | null,
): CapturedSlotMismatch | null {
  const capturedSlot = match?.officialSlot;
  if (capturedSlot === undefined || capturedSlot === officialSlot) return null;
  return new CapturedSlotMismatch({
    code: "results.captured_slot_mismatch",
    message: "A manual capture can only fill the official slot it was captured for",
    officialSlot,
    capturedSlot,
  });
}

/**
 * Rejects a proposal that moves a manual capture to another slot: swapped captures, or a
 * capture and its correction filling two slots. A missing capture is left to the eligibility
 * check of the write.
 */
export async function findCapturedSlotIssue(
  providerMatches: ProviderMatchReaderPort,
  selected: readonly OfficialSlotSelection[],
  scope: CandidateMatchScope,
): Promise<CapturedSlotMismatch | null> {
  for (const slot of selected) {
    if (slot.providerMatchRef.providerKey !== "manual") continue;
    const match = await providerMatches.getByExternalRef(slot.providerMatchRef, scope);
    const issue = capturedSlotIssue(slot, match);
    if (issue) return issue;
  }
  return null;
}
