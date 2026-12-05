import {
  err,
  ok,
  type ClockPort,
  type CompetitionId,
  type EncounterId,
  type OrganizationId,
  type Result,
} from "@futrob/shared-kernel";
import type { FixtureParticipantSlot, FixturePlan } from "../domain/entities/fixture-plan.ts";
import {
  AdvancementNotReversible,
  FixtureUpdateConflict,
} from "../domain/errors/fixture.errors.ts";
import type { EncounterMutationLockPort } from "../domain/ports/encounter-mutation-lock.port.ts";
import type { EncounterParticipantsChangePort } from "../domain/ports/encounter-participants-change.port.ts";
import type { EncounterScheduleRepository } from "../domain/ports/encounter-schedule.repository.ts";
import type { FixtureEncounterEditGuardPort } from "../domain/ports/fixture-editing.ports.ts";
import type { FixturePlanRepository } from "../domain/ports/fixture-plan.repository.ts";
import type { OfficialMatchRepository } from "../domain/ports/official-match.repository.ts";
import type { FixtureAdvancementChange } from "../domain/policies/reconcile-fixture-advancement.ts";
import { projectFixtureEncounter } from "./project-fixture-encounters.ts";

export interface ApplyFixtureAdvancementDependencies {
  readonly clock: ClockPort;
  readonly editGuard: FixtureEncounterEditGuardPort;
  readonly encounters: EncounterScheduleRepository;
  readonly fixtures: FixturePlanRepository;
  readonly matches: OfficialMatchRepository;
  readonly mutationLock: EncounterMutationLockPort;
  readonly participants: EncounterParticipantsChangePort;
}

/**
 * Writes the advanced slots a reconciliation derived. Each scheduled destination is locked from
 * its reversibility check until its last write, so a concurrent selection on it either runs
 * first and blocks the change or runs after and sees the new Teams. `held` names an Encounter
 * whose lock the caller already holds.
 */
export function applyFixtureAdvancement(
  deps: ApplyFixtureAdvancementDependencies,
  input: {
    readonly organizationId: OrganizationId;
    readonly competitionId: CompetitionId;
    readonly plan: FixturePlan;
    readonly changes: readonly FixtureAdvancementChange[];
    readonly held?: EncounterId;
  },
): Promise<
  Result<
    { readonly changedEncounterIds: readonly EncounterId[] },
    AdvancementNotReversible | FixtureUpdateConflict
  >
> {
  const locked = input.changes
    .filter(
      (change) => movesTeams(change) && change.before.series && change.before.id !== input.held,
    )
    .map(({ before }) => before.id)
    .sort();
  return withLocks(deps.mutationLock, locked, () => write(deps, input));
}

/** Holds every Encounter's lock in id order, so two writers never wait on each other. */
export function withLocks<T>(
  lock: EncounterMutationLockPort,
  encounterIds: readonly EncounterId[],
  run: () => Promise<T>,
): Promise<T> {
  const [first, ...rest] = encounterIds;
  if (first === undefined) return run();
  return lock.runExclusive(first, () => withLocks(lock, rest, run));
}

async function write(
  deps: ApplyFixtureAdvancementDependencies,
  input: {
    readonly organizationId: OrganizationId;
    readonly competitionId: CompetitionId;
    readonly plan: FixturePlan;
    readonly changes: readonly FixtureAdvancementChange[];
  },
): Promise<
  Result<
    { readonly changedEncounterIds: readonly EncounterId[] },
    AdvancementNotReversible | FixtureUpdateConflict
  >
> {
  const { plan, changes } = input;
  const scope = { organizationId: input.organizationId, competitionId: input.competitionId };
  for (const change of changes) {
    const { before } = change;
    if (
      movesTeams(change) &&
      before.series &&
      !(await deps.editGuard.canEdit({ ...scope, encounterId: before.id }))
    ) {
      return err(
        new AdvancementNotReversible({
          code: "scheduling.advancement_not_reversible",
          message: "A later Encounter already has a selection or official result",
          encounterId: before.id,
        }),
      );
    }
  }

  let revision = plan.revision;
  for (const change of changes) {
    const { before, after } = change;
    const updated = await deps.fixtures.updateEncounter({
      organizationId: plan.organizationId,
      competitionId: plan.competitionId,
      fixturePlanId: plan.id,
      revision,
      encounter: after,
    });
    if (!updated) {
      return err(
        new FixtureUpdateConflict({
          code: "scheduling.fixture_update_conflict",
          message: "The fixture changed concurrently",
        }),
      );
    }
    revision = updated.revision;
    // Only slot metadata moved (a tie decision a deduction made unnecessary): the Encounter, its
    // schedule and whoever plays it stay as they are.
    if (!movesTeams(change)) continue;
    if (after.series) {
      await projectFixtureEncounter(deps, updated, after);
    } else if (before.series) {
      await deps.encounters.deleteByEncounterIds([before.id]);
    }
    if (before.series || after.series) {
      await deps.participants.participantsChanged({ ...scope, encounterId: after.id });
    }
  }
  return ok({ changedEncounterIds: changes.map(({ after }) => after.id) });
}

/**
 * Whether a change touches who plays the Encounter or its series. One that keeps both Teams on
 * the same sides and the same series only rewrites slot metadata, such as a `tieBreak` a
 * deduction made unnecessary, so it needs no reversibility check, projection or notice.
 */
function movesTeams({ before, after }: FixtureAdvancementChange): boolean {
  return !(
    sameTeam(before.home, after.home) &&
    sameTeam(before.away, after.away) &&
    JSON.stringify(before.series) === JSON.stringify(after.series)
  );
}

function sameTeam(before: FixtureParticipantSlot, after: FixtureParticipantSlot): boolean {
  return before.kind === "team" && after.kind === "team" && before.teamId === after.teamId;
}
