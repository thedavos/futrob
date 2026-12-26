import type {
  CaptureManualMatchesError,
  CaptureManualMatchesInput,
  CaptureManualMatchesUseCase,
  ManualMatchCapture,
} from "@futrob/game-data";
import {
  CandidateDataUnavailable,
  type AssociateEncounterCandidatesUseCase,
} from "@futrob/results";
import type { EncounterMutationLockPort } from "@futrob/scheduling";
import { err, type Result, type TransactionPort } from "@futrob/shared-kernel";

/**
 * Stores a manual capture in game-data and makes it an eligible candidate in results, in one
 * transaction under the Encounter lock. It never proposes, approves or projects anything:
 * the selection commands do that with the returned references (ADR-0016).
 */
export class CaptureManualCandidatesFlow {
  constructor(
    private readonly deps: {
      readonly capture: Pick<CaptureManualMatchesUseCase, "execute">;
      readonly associate: Pick<AssociateEncounterCandidatesUseCase, "execute">;
      readonly transaction: TransactionPort;
      readonly encounterLock: EncounterMutationLockPort;
    },
  ) {}

  async execute(
    input: CaptureManualMatchesInput,
  ): Promise<
    Result<readonly ManualMatchCapture[], CaptureManualMatchesError | CandidateDataUnavailable>
  > {
    try {
      return await this.deps.transaction.runInTransaction(() =>
        this.deps.encounterLock.runExclusive(input.encounterId, async () => {
          const captured = await this.deps.capture.execute(input);
          if (captured.isErr()) return captured;
          const associated = await this.deps.associate.execute(input);
          // Thrown so the stored capture rolls back with it.
          if (associated.isErr()) throw associated.error;
          return captured;
        }),
      );
    } catch (error) {
      if (CandidateDataUnavailable.is(error)) return err(error);
      throw error;
    }
  }
}
