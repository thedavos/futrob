import {
  err,
  ok,
  type ActorId,
  type AuthorizationPort,
  type ClockPort,
  type CompetitionId,
  type EncounterId,
  type EventPublisherPort,
  type IdGeneratorPort,
  type OrganizationId,
  type Result,
  type TeamId,
  type TransactionPort,
} from "@futrob/shared-kernel";
import type {
  FixtureEncounter,
  FixtureParticipantSlot,
  FixturePlan,
} from "../domain/entities/fixture-plan.ts";
import {
  FixtureAuthorizationForbidden,
  FixtureEncounterNotEditable,
  FixtureEncounterNotFound,
  FixturePlanNotFound,
  FixtureUpdateConflict,
  InvalidFixtureConfiguration,
  type EditFixtureEncounterError,
} from "../domain/errors/fixture.errors.ts";
import type { EncounterRescheduledEvent } from "../domain/events/encounter-rescheduled.event.ts";
import type { EncounterMutationLockPort } from "../domain/ports/encounter-mutation-lock.port.ts";
import type { EncounterParticipantsChangePort } from "../domain/ports/encounter-participants-change.port.ts";
import type { EncounterScheduleRepository } from "../domain/ports/encounter-schedule.repository.ts";
import type { EncounterStartChangePort } from "../domain/ports/encounter-start-change.port.ts";
import type {
  FixtureAuditPort,
  FixtureEncounterEditGuardPort,
} from "../domain/ports/fixture-editing.ports.ts";
import type {
  CompetitionFixtureSourcePort,
  FixturePlanRepository,
} from "../domain/ports/fixture-plan.repository.ts";
import type { FixtureEncounterRescheduleLogPort } from "../domain/ports/fixture-encounter-reschedule-log.port.ts";
import type { OfficialMatchRepository } from "../domain/ports/official-match.repository.ts";
import {
  encountersEqual,
  findEncounter,
  hasDuplicateMatchup,
  hasTeamCollision,
  teamsInGroup,
} from "../domain/policies/edit-fixture-encounter.ts";
import { ENCOUNTER_PERMISSION } from "../domain/policies/encounter-permissions.ts";
import { projectFixtureEncounter } from "./project-fixture-encounters.ts";
import { shiftOfficialMatches } from "./shift-official-matches.ts";

export interface EditFixtureEncounterInput {
  readonly actorId: ActorId;
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
  readonly fixturePlanId: string;
  readonly encounterId: EncounterId;
  readonly scheduledStartAt?: Date;
  readonly homeTeamId?: TeamId;
  readonly awayTeamId?: TeamId;
  readonly reason: string;
  readonly requestId: string;
}

export class EditFixtureEncounterUseCase {
  constructor(
    private readonly deps: {
      readonly authorization: AuthorizationPort;
      readonly audit: FixtureAuditPort;
      readonly clock: ClockPort;
      readonly editGuard: FixtureEncounterEditGuardPort;
      readonly encounters: EncounterScheduleRepository;
      readonly eventPublisher: EventPublisherPort;
      readonly fixtures: FixturePlanRepository;
      readonly ids: IdGeneratorPort;
      readonly matches: OfficialMatchRepository;
      readonly mutationLock: EncounterMutationLockPort;
      /** Withdraws the previous pairing's candidates inside this transaction. */
      readonly participants: EncounterParticipantsChangePort;
      /** Durable handoff of a moved start to the candidate recalculation (#112, #360). */
      readonly rescheduleLog: FixtureEncounterRescheduleLogPort;
      readonly source: CompetitionFixtureSourcePort;
      /** Withdraws the previous start's candidates inside this transaction. */
      readonly starts: EncounterStartChangePort;
      readonly transaction: TransactionPort;
    },
  ) {}

  async execute(
    input: EditFixtureEncounterInput,
  ): Promise<Result<FixturePlan, EditFixtureEncounterError>> {
    const decision = await this.deps.authorization.decide({
      actorId: input.actorId,
      permission: ENCOUNTER_PERMISSION.scheduleManage,
      scope: {
        organizationId: input.organizationId,
        competitionId: input.competitionId,
        encounterId: input.encounterId,
      },
    });
    if (!decision.allowed) {
      return err(
        new FixtureAuthorizationForbidden({
          code: "authorization.forbidden",
          message: "Cannot edit this fixture encounter",
          permission: ENCOUNTER_PERMISSION.scheduleManage,
        }),
      );
    }

    const reason = input.reason.trim();
    if (
      !reason ||
      !input.requestId.trim() ||
      (input.scheduledStartAt && !Number.isFinite(input.scheduledStartAt.getTime())) ||
      (input.homeTeamId === undefined) !== (input.awayTeamId === undefined) ||
      (input.homeTeamId !== undefined && input.homeTeamId === input.awayTeamId)
    ) {
      return err(invalid("The edit requires a reason, request ID, and valid schedule or pairing"));
    }

    return this.deps.transaction.runInTransaction(() =>
      this.deps.mutationLock.runExclusive(input.encounterId, async () => {
        const plan = await this.deps.fixtures.findById(
          input.organizationId,
          input.competitionId,
          input.fixturePlanId,
        );
        if (!plan) {
          return err(
            new FixturePlanNotFound({
              code: "scheduling.fixture_plan_not_found",
              message: "Fixture plan not found",
              competitionId: input.competitionId,
            }),
          );
        }
        if (plan.status === "superseded") {
          return err(
            new FixtureEncounterNotEditable({
              code: "scheduling.fixture_encounter_not_editable",
              message: "A superseded fixture cannot be edited",
              encounterId: input.encounterId,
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
          if (
            prior.action !== "edit" ||
            prior.fixturePlanId !== input.fixturePlanId ||
            prior.encounterId !== input.encounterId
          ) {
            return err(invalid("requestId was already used for a different fixture edit"));
          }
          return ok(plan);
        }
        if (plan.format === "swiss") {
          if (input.homeTeamId || input.awayTeamId) {
            return err(invalid("Swiss pairings come from the standings and cannot be edited"));
          }
          // Series is null on a bye and on a closed encounter: projecting either would revive it.
          if (!before.series) {
            return err(
              new FixtureEncounterNotEditable({
                code: "scheduling.fixture_encounter_not_editable",
                message: "A bye or a closed Swiss encounter cannot be edited",
                encounterId: input.encounterId,
              }),
            );
          }
        }
        if (!(await this.deps.editGuard.canEdit(input))) {
          return err(
            new FixtureEncounterNotEditable({
              code: "scheduling.fixture_encounter_not_editable",
              message: "An encounter with a pending selection or official result cannot be edited",
              encounterId: input.encounterId,
            }),
          );
        }

        if (input.homeTeamId && input.awayTeamId) {
          const pairingError = await validatePairingChange(
            this.deps.source,
            plan,
            before,
            input,
            input.homeTeamId,
            input.awayTeamId,
          );
          if (pairingError) return err(pairingError);
        }

        let after: FixtureEncounter = { ...before };
        if (input.scheduledStartAt) {
          after = { ...after, scheduledStartAt: input.scheduledStartAt };
        }
        if (input.homeTeamId && input.awayTeamId) {
          after = {
            ...after,
            home: pairedSlot(before.home, input.homeTeamId),
            away: pairedSlot(before.away, input.awayTeamId),
          };
        }
        if (encountersEqual(before, after)) return ok(plan);
        if (hasTeamCollision(plan, after)) {
          return err(invalid("A Team cannot have two encounters at the same scheduled time"));
        }
        if (!sameTeams(before, after) && hasDuplicateMatchup(plan, after)) {
          return err(invalid("This pairing already exists in the fixture"));
        }

        const updated = await this.deps.fixtures.updateEncounter({
          organizationId: input.organizationId,
          competitionId: input.competitionId,
          fixturePlanId: input.fixturePlanId,
          revision: plan.revision,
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
        const moved = before.scheduledStartAt.getTime() !== after.scheduledStartAt.getTime();
        if (moved) {
          await shiftOfficialMatches(
            this.deps.matches,
            input.encounterId,
            before,
            after.scheduledStartAt,
          );
        }
        await projectFixtureEncounter(this.deps, updated, after);
        const scope = {
          organizationId: input.organizationId,
          competitionId: input.competitionId,
          encounterId: input.encounterId,
        };
        // Only an Encounter between two Teams has candidates to withdraw or recalculate.
        const hasCandidates = teamOf(after.home) !== null && teamOf(after.away) !== null;
        if (!sameTeams(before, after)) {
          // Re-associates the new pairing against the new start too.
          await this.deps.participants.participantsChanged(scope);
        } else if (moved && hasCandidates) {
          // Nobody may officialize a match of the previous start while the recalculation waits.
          await this.deps.starts.startChanged(scope);
        }
        const occurredAt = this.deps.clock.now();
        if (moved && hasCandidates) {
          await this.deps.rescheduleLog.record({
            id: this.deps.ids.generate(),
            organizationId: input.organizationId,
            competitionId: input.competitionId,
            fixturePlanId: input.fixturePlanId,
            encounterId: input.encounterId,
            requestId: input.requestId,
            appliedBy: input.actorId,
            previousStartAt: before.scheduledStartAt,
            appliedStartAt: after.scheduledStartAt,
            appliedAt: occurredAt,
          });
        }
        await this.deps.audit.append({
          action: "edit",
          organizationId: input.organizationId,
          competitionId: input.competitionId,
          fixturePlanId: input.fixturePlanId,
          encounterId: input.encounterId,
          actorId: input.actorId,
          requestId: input.requestId,
          reason,
          occurredAt,
          before,
          after,
        });
        if (moved) {
          const event: EncounterRescheduledEvent = {
            eventName: "scheduling.encounter-rescheduled",
            occurredAt: occurredAt.toISOString(),
            correlationId: input.requestId,
            payload: {
              encounterId: input.encounterId,
              previousStartAt: before.scheduledStartAt.toISOString(),
              newStartAt: after.scheduledStartAt.toISOString(),
              scope: { type: "entire_encounter" },
              approvedBy: input.actorId,
            },
          };
          await this.deps.eventPublisher.publish(event);
        }
        return ok(updated);
      }),
    );
  }
}

async function validatePairingChange(
  sourcePort: CompetitionFixtureSourcePort,
  plan: FixturePlan,
  before: FixtureEncounter,
  input: EditFixtureEncounterInput,
  homeTeamId: TeamId,
  awayTeamId: TeamId,
): Promise<InvalidFixtureConfiguration | null> {
  if (before.home.kind !== "team" || before.away.kind !== "team") {
    return invalid("Only team-vs-team encounters can change pairing");
  }
  if (
    (before.home.advancedFrom && before.home.teamId !== homeTeamId) ||
    (before.away.advancedFrom && before.away.teamId !== awayTeamId)
  ) {
    return invalid("A Team that advanced from an earlier result or bye cannot be replaced");
  }

  const source = await sourcePort.load(input);
  const approved = new Set(source?.approvedParticipants ?? []);
  if (
    source?.organizationId !== input.organizationId ||
    source?.competitionId !== input.competitionId ||
    !approved.has(homeTeamId) ||
    !approved.has(awayTeamId)
  ) {
    return invalid("Both Teams must be approved participants in this competition");
  }
  if (before.groupId) {
    const groupTeams = teamsInGroup(plan, before.groupId);
    if (!groupTeams.has(homeTeamId) || !groupTeams.has(awayTeamId)) {
      return invalid("Both Teams must belong to this group");
    }
  }
  return null;
}

function invalid(message: string): InvalidFixtureConfiguration {
  return new InvalidFixtureConfiguration({
    code: "scheduling.invalid_fixture_configuration",
    message,
  });
}

function teamOf(slot: FixtureParticipantSlot): TeamId | null {
  return slot.kind === "team" ? slot.teamId : null;
}

function sameTeams(before: FixtureEncounter, after: FixtureEncounter): boolean {
  return teamOf(before.home) === teamOf(after.home) && teamOf(before.away) === teamOf(after.away);
}

/** Keeps the slot, and the result it advanced from, when its Team stays on that side. */
function pairedSlot(slot: FixtureParticipantSlot, teamId: TeamId): FixtureParticipantSlot {
  return slot.kind === "team" && slot.teamId === teamId ? slot : { kind: "team", teamId };
}
