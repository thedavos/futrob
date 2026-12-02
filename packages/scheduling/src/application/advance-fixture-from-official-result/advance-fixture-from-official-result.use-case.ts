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
  TieRequiresOrganizerReview,
  type AdvanceFixtureFromOfficialResultError,
} from "../../domain/errors/fixture.errors.ts";
import type { CompetitionFixtureSourcePort } from "../../domain/ports/fixture-plan.repository.ts";
import type { OfficialEncounterScoreReaderPort } from "../../domain/ports/official-encounter-score-reader.port.ts";
import { findEncounter } from "../../domain/policies/edit-fixture-encounter.ts";
import {
  hasAdvancementSlots,
  placeholderDependsOn,
  reconcileFixtureAdvancement,
} from "../../domain/policies/reconcile-fixture-advancement.ts";
import {
  applyFixtureAdvancement,
  type ApplyFixtureAdvancementDependencies,
} from "../apply-fixture-advancement.ts";
import type { ReconcileSwissRoundsUseCase } from "../swiss/reconcile-swiss-rounds.use-case.ts";

export interface AdvanceFixtureFromOfficialResultInput {
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
  /** Encounter whose official result was approved or voided. */
  readonly encounterId: EncounterId;
}

export interface AdvanceFixtureFromOfficialResultOutput {
  readonly changedEncounterIds: readonly EncounterId[];
}

/**
 * Converges the advanced slots of the Encounter's fixture to its approved official results:
 * fills winner, group-rank and stage-rank slots (ranking after active point deductions), and
 * restores the placeholder when a source result is voided. Writes nothing when the Encounter's destination is tied (DEC-017) or when
 * a destination to change already has a selection or official result.
 *
 * The caller holds the triggering Encounter's lock. Each scheduled destination is locked from
 * its reversibility check until its last write, so a concurrent selection on it either runs
 * first and blocks the change or runs after and sees the new Teams.
 */
export class AdvanceFixtureFromOfficialResultUseCase {
  constructor(
    private readonly deps: ApplyFixtureAdvancementDependencies & {
      readonly scores: OfficialEncounterScoreReaderPort;
      readonly source: CompetitionFixtureSourcePort;
      readonly swissRounds: Pick<ReconcileSwissRoundsUseCase, "execute">;
    },
  ) {}

  async execute(
    input: AdvanceFixtureFromOfficialResultInput,
  ): Promise<
    Result<AdvanceFixtureFromOfficialResultOutput, AdvanceFixtureFromOfficialResultError>
  > {
    const plans = await this.deps.fixtures.listActive(input.organizationId, input.competitionId);
    const plan = plans.find((candidate) => findEncounter(candidate, input.encounterId));
    const trigger = plan ? findEncounter(plan, input.encounterId) : null;
    if (!plan || !trigger) return ok({ changedEncounterIds: [] });
    if (plan.format === "swiss") {
      return this.deps.swissRounds.execute({
        organizationId: input.organizationId,
        competitionId: input.competitionId,
        heldEncounterIds: [input.encounterId],
      });
    }
    if (!hasAdvancementSlots(plan)) return ok({ changedEncounterIds: [] });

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
    const advancement = reconcileFixtureAdvancement({
      plan,
      scores: await this.deps.scores.listApproved(input),
      standingPoints: source.standingPoints,
      pointDeductions: source.pointDeductions,
      advancedResolutionMode: source.resolutionModes.knockout,
    });

    if (advancement.ties.some((placeholder) => placeholderDependsOn(placeholder, trigger))) {
      return err(
        new TieRequiresOrganizerReview({
          code: "scheduling.tie_requires_organizer_review",
          message: "The result is tied and no tie-break data is configured",
          encounterId: input.encounterId,
        }),
      );
    }
    return applyFixtureAdvancement(this.deps, {
      organizationId: input.organizationId,
      competitionId: input.competitionId,
      plan,
      changes: advancement.changes,
      held: trigger.id,
    });
  }
}
