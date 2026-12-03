import {
  err,
  ok,
  Panic,
  type ActorId,
  type AuthorizationPort,
  type CompetitionId,
  type EncounterId,
  type OrganizationId,
  type Result,
  type TeamId,
} from "@futrob/shared-kernel";
import type { FixtureEncounter, FixturePlan } from "../domain/entities/fixture-plan.ts";
import {
  FixtureAuthorizationForbidden,
  FixtureEncounterNotFound,
  FixturePlanNotFound,
  FixtureSourceNotFound,
  FixtureTieCandidateInvalid,
  FixtureTieNotDecided,
  FixtureTieNotPending,
  InvalidFixtureConfiguration,
  type ResolveFixtureTieError,
} from "../domain/errors/fixture.errors.ts";
import type { FixtureAuditEntry, FixtureAuditPort } from "../domain/ports/fixture-editing.ports.ts";
import type { CompetitionFixtureSourcePort } from "../domain/ports/fixture-plan.repository.ts";
import type { OfficialEncounterScoreReaderPort } from "../domain/ports/official-encounter-score-reader.port.ts";
import { findEncounter } from "../domain/policies/edit-fixture-encounter.ts";
import { ENCOUNTER_PERMISSION } from "../domain/policies/encounter-permissions.ts";
import {
  placeholderKey,
  placeholderOf,
  reconcileFixtureAdvancement,
  type FixtureSide,
} from "../domain/policies/reconcile-fixture-advancement.ts";
import {
  applyFixtureAdvancement,
  type ApplyFixtureAdvancementDependencies,
} from "./apply-fixture-advancement.ts";

export interface ResolveFixtureTieInput {
  readonly actorId: ActorId;
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
  readonly fixturePlanId: string;
  /** The Encounter whose slot is tied, not the source of the tie. */
  readonly encounterId: EncounterId;
  readonly side: FixtureSide;
  /** One of the tied Teams, or null to clear the choice and leave the slot pending again. */
  readonly teamId: TeamId | null;
  readonly reason: string;
  readonly requestId: string;
}

/**
 * The organizer settles a tied advanced slot (DEC-017, #357): chooses one of the tied Teams,
 * changes that choice, or clears it. The choice is stored on the slot, so every later
 * reconciliation keeps it while the source stays tied between the same Teams and restores the
 * placeholder otherwise. Writing it advances the fixture like an approval does: the destination
 * gets its series and schedule once both sides are Teams, and the owners of per-Encounter data
 * hear about the new Teams.
 *
 * The caller runs it in a transaction, under the competition lock, and rolls back on failure;
 * the destinations that already have a series are locked while they are checked and written.
 */
export class ResolveFixtureTieUseCase {
  constructor(
    private readonly deps: ApplyFixtureAdvancementDependencies & {
      readonly audit: FixtureAuditPort;
      readonly authorization: AuthorizationPort;
      readonly scores: OfficialEncounterScoreReaderPort;
      readonly source: CompetitionFixtureSourcePort;
    },
  ) {}

  async execute(
    input: ResolveFixtureTieInput,
  ): Promise<Result<FixturePlan, ResolveFixtureTieError>> {
    // Competition scope: a tied destination has no schedule yet, so it cannot scope a decision.
    const decision = await this.deps.authorization.decide({
      actorId: input.actorId,
      permission: ENCOUNTER_PERMISSION.scheduleManage,
      scope: { organizationId: input.organizationId, competitionId: input.competitionId },
    });
    if (!decision.allowed) {
      return err(
        new FixtureAuthorizationForbidden({
          code: "authorization.forbidden",
          message: "Cannot resolve ties in this fixture",
          permission: ENCOUNTER_PERMISSION.scheduleManage,
        }),
      );
    }
    const reason = input.reason.trim();
    if (!reason || !input.requestId.trim()) {
      return err(invalid("A tie decision requires a reason and a request ID"));
    }

    const plan = await this.deps.fixtures.findById(
      input.organizationId,
      input.competitionId,
      input.fixturePlanId,
    );
    if (!plan || plan.status !== "active") {
      return err(
        new FixturePlanNotFound({
          code: "scheduling.fixture_plan_not_found",
          message: "Fixture plan not found",
          competitionId: input.competitionId,
        }),
      );
    }
    const before = findEncounter(plan, input.encounterId);
    if (!before) {
      return err(
        new FixtureEncounterNotFound({
          code: "scheduling.fixture_encounter_not_found",
          message: "Fixture encounter not found",
          encounterId: input.encounterId,
        }),
      );
    }

    const prior = await this.deps.audit.findByRequestId(
      input.organizationId,
      input.competitionId,
      input.requestId,
    );
    if (prior) {
      return isSameDecision(prior, input)
        ? ok(plan)
        : err(invalid("requestId was already used for a different fixture command"));
    }

    const placeholder = placeholderOf(before[input.side]);
    if (!placeholder) {
      return err(
        input.teamId === null ? notDecided(input.encounterId) : notPending(input.encounterId),
      );
    }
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
    const rules = {
      plan,
      scores: await this.deps.scores.listApproved(input),
      standingPoints: source.standingPoints,
      pointDeductions: source.pointDeductions,
      advancedResolutionMode: source.resolutionModes.knockout,
    };
    const tie = reconcileFixtureAdvancement(rules).ties.find(
      (candidate) => candidate.encounterId === input.encounterId && candidate.side === input.side,
    );
    if (input.teamId === null) {
      if (!tie?.decidedTeamId) return err(notDecided(input.encounterId));
    } else {
      if (!tie) return err(notPending(input.encounterId));
      if (!tie.candidateTeamIds.includes(input.teamId)) {
        return err(
          new FixtureTieCandidateInvalid({
            code: "scheduling.fixture_tie_candidate_invalid",
            message: "The Team is not one of the tied Teams this slot may take",
            encounterId: input.encounterId,
            teamId: input.teamId,
          }),
        );
      }
    }

    const { changes } = reconcileFixtureAdvancement({
      ...rules,
      tieDecisions: new Map([[placeholderKey(placeholder), input.teamId]]),
    });
    // Choosing the Team already in place converges with nothing to write.
    if (changes.length === 0) return ok(plan);
    const after = changes.find((change) => change.after.id === input.encounterId)?.after;
    const facingItself = after ? teamFacingItself(after) : null;
    if (facingItself) {
      return err(
        new FixtureTieCandidateInvalid({
          code: "scheduling.fixture_tie_candidate_invalid",
          message: "A Team cannot face itself",
          encounterId: input.encounterId,
          teamId: facingItself,
        }),
      );
    }

    const applied = await applyFixtureAdvancement(this.deps, {
      organizationId: input.organizationId,
      competitionId: input.competitionId,
      plan,
      changes,
    });
    if (applied.isErr()) return err(applied.error);
    const updated = await this.deps.fixtures.findById(
      input.organizationId,
      input.competitionId,
      input.fixturePlanId,
    );
    if (!updated) {
      throw new Panic("The fixture plan disappeared while its tie was being resolved");
    }
    await this.deps.audit.append({
      action: input.teamId === null ? "tie_cleared" : "tie_resolved",
      organizationId: input.organizationId,
      competitionId: input.competitionId,
      fixturePlanId: input.fixturePlanId,
      encounterId: input.encounterId,
      actorId: input.actorId,
      requestId: input.requestId,
      reason,
      occurredAt: this.deps.clock.now(),
      before,
      after: findEncounter(updated, input.encounterId) ?? before,
    });
    return ok(updated);
  }
}

/**
 * A replayed request names the same slot and the same choice it made the first time. The slot is
 * the one the organizer decided: it held the cleared decision before, or holds the chosen one
 * after. A side that merely followed in the same cluster never carries a `tieBreak`.
 */
function isSameDecision(prior: FixtureAuditEntry, input: ResolveFixtureTieInput): boolean {
  if (prior.fixturePlanId !== input.fixturePlanId || prior.encounterId !== input.encounterId) {
    return false;
  }
  const before = prior.before[input.side];
  const after = prior.after[input.side];
  if (input.teamId === null) {
    return (
      prior.action === "tie_cleared" &&
      before.kind === "team" &&
      before.tieBreak !== undefined &&
      after.kind !== "team"
    );
  }
  return (
    prior.action === "tie_resolved" &&
    after.kind === "team" &&
    after.tieBreak !== undefined &&
    after.teamId === input.teamId
  );
}

function teamFacingItself({ home, away }: FixtureEncounter): TeamId | null {
  return home.kind === "team" && away.kind === "team" && home.teamId === away.teamId
    ? home.teamId
    : null;
}

function notPending(encounterId: EncounterId): FixtureTieNotPending {
  return new FixtureTieNotPending({
    code: "scheduling.fixture_tie_not_pending",
    message: "This slot is not waiting on a tie",
    encounterId,
  });
}

function notDecided(encounterId: EncounterId): FixtureTieNotDecided {
  return new FixtureTieNotDecided({
    code: "scheduling.fixture_tie_not_decided",
    message: "This slot has no tie decision to clear",
    encounterId,
  });
}

function invalid(message: string): InvalidFixtureConfiguration {
  return new InvalidFixtureConfiguration({
    code: "scheduling.invalid_fixture_configuration",
    message,
  });
}
