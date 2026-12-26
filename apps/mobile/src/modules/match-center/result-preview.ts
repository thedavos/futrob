import {
  candidateOrientation,
  previewApprovedEncounter,
  previewEncounter,
  referenceKey,
  type AdministrativeInput,
  type AdministrativeIntent,
} from "@futrob/sdk";
import type { Shared } from "./selection-record";

// Orient provider games first. Manual scores already follow fixture order.
export function resultPreview({ view, candidates, manual }: Shared, input: AdministrativeInput) {
  const key = (slot: number) => {
    const pick = input.slots.find((s) => s.officialSlot === slot);
    return pick?.source === "provider" && pick.providerExternalId
      ? referenceKey({
          providerKey: manual ? "manual" : "ea-clubs",
          externalId: pick.providerExternalId,
        })
      : null;
  };
  const assignments = { 1: key(1), 2: key(2) };
  const ea = previewEncounter(view, candidates, assignments);
  const score = [];
  for (const slot of input.slots) {
    if (slot.source === "administrative") {
      score.push({ homeGoals: Number(slot.homeGoals), awayGoals: Number(slot.awayGoals) });
    } else {
      const game = ea.slots.find((s) => s.slot === slot.officialSlot);
      if (game?.kind !== "scored" || !game.candidate || !candidateOrientation(view, game.candidate))
        return null;
      score.push({ homeGoals: game.score.home, awayGoals: game.score.away });
    }
  }
  return previewApprovedEncounter({ ...view, score }, candidates, assignments);
}

/** The shared model names EA as the provider; a typed-in score has its own. */
export function sourced(intent: AdministrativeIntent, { manual }: Shared): AdministrativeIntent {
  if (!manual) return intent;
  const slots = intent.request.slots.map((slot) =>
    slot.source === "provider"
      ? { ...slot, providerMatchRef: { ...slot.providerMatchRef, providerKey: "manual" as const } }
      : slot,
  );
  return { ...intent, request: { ...intent.request, slots } };
}
