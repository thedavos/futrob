import {
  err,
  ok,
  type CompetitionId,
  type EncounterId,
  type OrganizationId,
  type Result,
} from "@futrob/shared-kernel";
import {
  FixtureSourceNotFound,
  type AdvancementNotReversible,
  type FixtureUpdateConflict,
} from "../../domain/errors/fixture.errors.ts";
import type { CompetitionFixtureSourcePort } from "../../domain/ports/fixture-plan.repository.ts";
import type { OfficialEncounterScoreReaderPort } from "../../domain/ports/official-encounter-score-reader.port.ts";
import {
  hasAdvancementSlots,
  reconcileFixtureAdvancement,
} from "../../domain/policies/reconcile-fixture-advancement.ts";
import {
  applyFixtureAdvancement,
  type ApplyFixtureAdvancementDependencies,
} from "../apply-fixture-advancement.ts";

export interface ReconcileCompetitionFixtureInput {
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
}

export interface ReconcileCompetitionFixtureOutput {
  readonly changedEncounterIds: readonly EncounterId[];
}

export type ReconcileCompetitionFixtureError =
  | FixtureSourceNotFound
  | AdvancementNotReversible
  | FixtureUpdateConflict;

/**
 * Converges every advanced slot of the competition's fixtures to the current approved results
 * and active point deductions, with no triggering Encounter (#359). Imposing or revoking a
 * deduction runs it so the qualifiers match the official table. A rank the deduction leaves
 * tied keeps its placeholder for the organizer (DEC-017) instead of failing.
 *
 * Swiss pairing is out of scope: deductions only weigh on rounds still to pair (ADR-0028), so
 * an already paired round is never redrawn here. The caller holds the competition lock.
 */
export class ReconcileCompetitionFixtureUseCase {
  constructor(
    private readonly deps: ApplyFixtureAdvancementDependencies & {
      readonly scores: OfficialEncounterScoreReaderPort;
      readonly source: CompetitionFixtureSourcePort;
    },
  ) {}

  async execute(
    input: ReconcileCompetitionFixtureInput,
  ): Promise<Result<ReconcileCompetitionFixtureOutput, ReconcileCompetitionFixtureError>> {
    const plans = (
      await this.deps.fixtures.listActive(input.organizationId, input.competitionId)
    ).filter((plan) => plan.format !== "swiss" && hasAdvancementSlots(plan));
    if (plans.length === 0) return ok({ changedEncounterIds: [] });

    const source = await this.deps.source.load(input);
    if (!source) {
      return err(
        new FixtureSourceNotFound({
          code: "scheduling.fixture_source_not_found",
          message: "Competition rules for fixture advancement were not found",
          competitionId: input.competitionId,
        }),
      );
    }
    const scores = await this.deps.scores.listApproved(input);
    const changedEncounterIds: EncounterId[] = [];
    for (const plan of plans) {
      const { changes } = reconcileFixtureAdvancement({
        plan,
        scores,
        standingPoints: source.standingPoints,
        pointDeductions: source.pointDeductions,
        advancedResolutionMode: source.resolutionModes.knockout,
      });
      if (changes.length === 0) continue;
      const applied = await applyFixtureAdvancement(this.deps, { ...input, plan, changes });
      if (applied.isErr()) return err(applied.error);
      changedEncounterIds.push(...applied.value.changedEncounterIds);
    }
    return ok({ changedEncounterIds });
  }
}
