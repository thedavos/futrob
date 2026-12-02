import {
  err,
  ok,
  type ActorId,
  type AuthorizationPort,
  type ClockPort,
  type CompetitionId,
  type OrganizationId,
  type Result,
  type TransactionPort,
} from "@futrob/shared-kernel";
import type { CompetitionStatus } from "../../domain/entities/competition.ts";
import {
  CompetitionFinishConfirmationRequired,
  CompetitionNotFound,
  CompetitionTransitionNotAllowed,
  InvalidCompetitionLifecycleReason,
  type CompetitionLifecycleError,
  type FinishCompetitionError,
} from "../../domain/errors/competition.errors.ts";
import {
  COMPETITION_LIFECYCLE_REASON_MAX_LENGTH,
  COMPETITION_LIFECYCLE_TRANSITIONS,
  canApplyLifecycleAction,
  type CompetitionLifecycleAction,
} from "../../domain/policies/competition-lifecycle.ts";
import { COMPETITION_PERMISSION } from "../../domain/policies/competition-permissions.ts";
import type {
  CompetitionEncounterProgressPort,
  CompetitionLifecycleAuditPort,
  CompetitionQuotaLockPort,
} from "../../domain/ports/competition-lifecycle.ports.ts";
import type {
  CompetitionDraft,
  CompetitionRepository,
} from "../../domain/ports/competition.repository.ts";
import { competitionPermissionError } from "../require-competition-permission.ts";

export interface CompetitionLifecycleInput {
  readonly actorId: ActorId;
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
}

export interface FinishCompetitionInput extends CompetitionLifecycleInput {
  /** Required when Encounters of the active fixture are still unofficial. */
  readonly confirmUnofficialEncounters?: boolean;
  readonly reason?: string | null;
}

export interface CompetitionLifecycleDependencies {
  readonly competitions: CompetitionRepository;
  readonly authorization: AuthorizationPort;
  readonly clock: ClockPort;
  readonly transaction: TransactionPort;
  readonly quotaLock: CompetitionQuotaLockPort;
  readonly audit: CompetitionLifecycleAuditPort;
}

type StatusAction = Exclude<CompetitionLifecycleAction, "delete_draft">;

/**
 * Checks access, then reads, guards, writes and audits under the organization's quota lock in
 * one transaction, so a concurrent creation never sees a half-applied change.
 */
async function runLifecycleCommand<T, E>(
  deps: CompetitionLifecycleDependencies,
  input: CompetitionLifecycleInput,
  run: (current: CompetitionDraft) => Promise<Result<T, E | CompetitionLifecycleError>>,
): Promise<Result<T, E | CompetitionLifecycleError>> {
  const forbidden = await competitionPermissionError({
    authorization: deps.authorization,
    actorId: input.actorId,
    permission: COMPETITION_PERMISSION.publish,
    scope: { organizationId: input.organizationId, competitionId: input.competitionId },
  });
  if (forbidden) return err(forbidden);
  return deps.transaction.runInTransaction(() =>
    deps.quotaLock.runExclusive(input.organizationId, async () => {
      const current = await deps.competitions.findById(input.organizationId, input.competitionId);
      if (!current) return err(notFound());
      return run(current);
    }),
  );
}

async function changeStatus(
  deps: CompetitionLifecycleDependencies,
  input: CompetitionLifecycleInput,
  action: StatusAction,
  current: CompetitionDraft,
  reason: string | null = null,
): Promise<Result<CompetitionDraft, CompetitionLifecycleError>> {
  const from = current.competition.status;
  const to: CompetitionStatus = COMPETITION_LIFECYCLE_TRANSITIONS[action].to;
  const now = deps.clock.now();
  const changed = await deps.competitions.changeStatus(
    { ...current, competition: { ...current.competition, status: to, updatedAt: now } },
    from,
  );
  if (!changed) return err(notAllowed(action, from));
  await deps.audit.record({
    organizationId: input.organizationId,
    competitionId: input.competitionId,
    competitionName: current.competition.name,
    actorId: input.actorId,
    action,
    from,
    to,
    reason,
    occurredAt: now,
  });
  return ok(changed);
}

/**
 * The answer a command gets without writing: a replay of an applied command answers the current
 * state, a status it cannot start from answers 409. `null` means the command must run.
 */
function settledOutcome(
  action: StatusAction,
  current: CompetitionDraft,
): Result<CompetitionDraft, CompetitionLifecycleError> | null {
  const status = current.competition.status;
  if (status === COMPETITION_LIFECYCLE_TRANSITIONS[action].to) return ok(current);
  if (!canApplyLifecycleAction(action, status)) return err(notAllowed(action, status));
  return null;
}

class StatusLifecycleUseCase {
  constructor(
    private readonly action: StatusAction,
    protected readonly deps: CompetitionLifecycleDependencies,
  ) {}

  execute(
    input: CompetitionLifecycleInput,
  ): Promise<Result<CompetitionDraft, CompetitionLifecycleError>> {
    return runLifecycleCommand(this.deps, input, async (current) => {
      return (
        settledOutcome(this.action, current) ?? changeStatus(this.deps, input, this.action, current)
      );
    });
  }
}

/** `published → paused`. The competition keeps its plan slot so it can resume. */
export class PauseCompetitionUseCase extends StatusLifecycleUseCase {
  constructor(deps: CompetitionLifecycleDependencies) {
    super("pause", deps);
  }
}

/** `paused → published`. */
export class ResumeCompetitionUseCase extends StatusLifecycleUseCase {
  constructor(deps: CompetitionLifecycleDependencies) {
    super("resume", deps);
  }
}

/** `finished → archived`. The public portal stops serving it; internal history stays. */
export class ArchiveCompetitionUseCase extends StatusLifecycleUseCase {
  constructor(deps: CompetitionLifecycleDependencies) {
    super("archive", deps);
  }
}

/**
 * `published | paused → finished`. Frees the plan slot. Unofficial Encounters stay as they are,
 * but the organizer must confirm finishing with them.
 */
export class FinishCompetitionUseCase {
  constructor(
    private readonly deps: CompetitionLifecycleDependencies & {
      readonly encounters: CompetitionEncounterProgressPort;
    },
  ) {}

  execute(
    input: FinishCompetitionInput,
  ): Promise<Result<CompetitionDraft, FinishCompetitionError>> {
    const reason = input.reason?.trim() || null;
    return runLifecycleCommand<CompetitionDraft, FinishCompetitionError>(
      this.deps,
      input,
      async (current) => {
        if (reason && reason.length > COMPETITION_LIFECYCLE_REASON_MAX_LENGTH)
          return err(
            new InvalidCompetitionLifecycleReason({
              code: "competitions.invalid_lifecycle_reason",
              message: `The reason must be at most ${COMPETITION_LIFECYCLE_REASON_MAX_LENGTH} characters`,
            }),
          );
        const settled = settledOutcome("finish", current);
        if (settled) return settled;
        if (!input.confirmUnofficialEncounters) {
          const unofficialEncounters = await this.deps.encounters.countUnofficialEncounters(
            input.organizationId,
            input.competitionId,
          );
          if (unofficialEncounters > 0)
            return err(
              new CompetitionFinishConfirmationRequired({
                code: "competitions.finish_confirmation_required",
                message: "Encounters are still unofficial; confirm to finish anyway",
                unofficialEncounters,
              }),
            );
        }
        return changeStatus(this.deps, input, "finish", current, reason);
      },
    );
  }
}

/**
 * Removes a never-published draft and frees its plan slot. The audit entry keeps the draft's id
 * as its object but is not linked to the deleted row, so it survives the delete.
 */
export class DeleteCompetitionDraftUseCase {
  constructor(private readonly deps: CompetitionLifecycleDependencies) {}

  execute(
    input: CompetitionLifecycleInput,
  ): Promise<Result<{ readonly competitionId: CompetitionId }, CompetitionLifecycleError>> {
    return runLifecycleCommand(this.deps, input, async (current) => {
      const from = current.competition.status;
      if (!canApplyLifecycleAction("delete_draft", from))
        return err(notAllowed("delete_draft", from));
      const deleted = await this.deps.competitions.deleteDraft(
        input.organizationId,
        input.competitionId,
      );
      if (!deleted) return err(notAllowed("delete_draft", from));
      await this.deps.audit.record({
        organizationId: input.organizationId,
        competitionId: input.competitionId,
        competitionName: current.competition.name,
        actorId: input.actorId,
        action: "delete_draft",
        from,
        to: "deleted",
        reason: null,
        occurredAt: this.deps.clock.now(),
      });
      return ok({ competitionId: input.competitionId });
    });
  }
}

function notFound() {
  return new CompetitionNotFound({
    code: "competitions.not_found",
    message: "Competition not found",
  });
}

function notAllowed(action: CompetitionLifecycleAction, status: CompetitionStatus) {
  return new CompetitionTransitionNotAllowed({
    code: "competitions.transition_not_allowed",
    message: `Cannot ${action.replace("_", " ")} a competition in ${status}`,
    action,
    status,
  });
}
