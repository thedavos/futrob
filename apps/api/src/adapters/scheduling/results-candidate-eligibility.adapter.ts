import type {
  InvalidateEncounterCandidatesUseCase,
  RecalculateEncounterCandidatesUseCase,
} from "@futrob/results";
import type { EncounterParticipantsChangePort, EncounterStartChangePort } from "@futrob/scheduling";

/**
 * Keeps official result candidates aligned with an Encounter's Teams and start. A new pairing
 * withdraws the eligibility of the previous one, then re-associates the current one when the
 * Encounter is still scheduled; a removed Encounter keeps only ineligible evidence. A moved
 * start only withdraws: the candidate recalculation consumer associates the new window.
 */
export class ResultsCandidateEligibilityAdapter
  implements EncounterParticipantsChangePort, EncounterStartChangePort
{
  constructor(
    private readonly results: {
      readonly invalidateEncounterCandidates: Pick<InvalidateEncounterCandidatesUseCase, "execute">;
      readonly recalculateEncounterCandidates: Pick<
        RecalculateEncounterCandidatesUseCase,
        "execute"
      >;
    },
  ) {}

  async participantsChanged(
    input: Parameters<EncounterParticipantsChangePort["participantsChanged"]>[0],
  ): Promise<void> {
    const invalidated = await this.results.invalidateEncounterCandidates.execute(input);
    if (!invalidated.isOk()) throw invalidated.error;
    const recalculated = await this.results.recalculateEncounterCandidates.execute(input);
    if (recalculated.isOk() || recalculated.error.code === "results.encounter_not_found") return;
    throw recalculated.error;
  }

  async startChanged(
    input: Parameters<EncounterStartChangePort["startChanged"]>[0],
  ): Promise<void> {
    const invalidated = await this.results.invalidateEncounterCandidates.execute(input);
    if (!invalidated.isOk()) throw invalidated.error;
  }
}
