import {
  addDays,
  err,
  ok,
  type ActorId,
  type ClockPort,
  type EventPublisherPort,
  type Result,
  type TransactionPort,
} from "@futrob/shared-kernel";
import {
  AccountDeleted,
  AccountDeletionBlocked,
  AccountDeletionInProgress,
  AccountReauthenticationFailed,
} from "../../domain/errors/account-deletion.errors.ts";
import type {
  AccountDeletionBlockersPort,
  AccountDeletionRepository,
  ActorIdentityEraserPort,
  ActorSessionsPort,
  CredentialVerifierPort,
} from "../../domain/ports/account-deletion.port.ts";
import {
  ACCOUNT_DELETION_GRACE_DAYS,
  ACTOR_DELETED_EVENT,
  type AccountDeletionBlocker,
  type AccountDeletionState,
  type ActorDeletedEvent,
} from "../../domain/value-objects/account-deletion.ts";

/** What the account holder sees: where the account is, and what stands in the way. */
export interface AccountDeletionStatus {
  readonly state: Exclude<AccountDeletionState, { kind: "deleted" }>;
  readonly blockers: readonly AccountDeletionBlocker[];
}

/**
 * A deleted actor has no credentials left, so only service callers (CLI, jobs) can still ask
 * about it: they get an explicit refusal rather than an account that looks active.
 */
function visibleStatus(
  state: AccountDeletionState,
  blockers: readonly AccountDeletionBlocker[],
): Result<AccountDeletionStatus, AccountDeleted> {
  if (state.kind === "deleted") {
    return err(
      new AccountDeleted({
        code: "identity.account_deleted",
        message: "This account was deleted",
      }),
    );
  }
  return ok({ state, blockers });
}

export class GetAccountDeletionStatusUseCase {
  constructor(
    private readonly accounts: AccountDeletionRepository,
    private readonly blockers: AccountDeletionBlockersPort,
  ) {}

  async execute(input: {
    readonly actorId: ActorId;
  }): Promise<Result<AccountDeletionStatus, AccountDeleted>> {
    const [state, blockers] = await Promise.all([
      this.accounts.findState(input.actorId),
      this.blockers.listBlockers(input.actorId),
    ]);
    return visibleStatus(state, blockers);
  }
}

export interface RequestAccountDeletionInput {
  readonly actorId: ActorId;
  /** Re-entered by the account holder: a stolen session alone cannot delete the account. */
  readonly password: string;
}

export class RequestAccountDeletionUseCase {
  constructor(
    private readonly deps: {
      readonly accounts: AccountDeletionRepository;
      readonly blockers: AccountDeletionBlockersPort;
      readonly credentials: CredentialVerifierPort;
      readonly sessions: ActorSessionsPort;
      readonly clock: ClockPort;
      readonly graceDays?: number;
    },
  ) {}

  async execute(
    input: RequestAccountDeletionInput,
  ): Promise<
    Result<AccountDeletionStatus, AccountReauthenticationFailed | AccountDeletionBlocked>
  > {
    const verified = await this.deps.credentials.verifyPassword(input);
    if (!verified) {
      return err(
        new AccountReauthenticationFailed({
          code: "identity.reauthentication_failed",
          message: "The password does not match this account",
        }),
      );
    }

    const current = await this.deps.accounts.findState(input.actorId);
    if (current.kind === "scheduled") {
      await revokeSessions(this.deps, input.actorId);
      return ok({ state: current, blockers: [] });
    }

    const blockers = await this.deps.blockers.listBlockers(input.actorId);
    if (blockers.length > 0) {
      return err(
        new AccountDeletionBlocked({
          code: "identity.account_deletion_blocked",
          message: "Resolve the listed responsibilities before deleting the account",
          details: { blockers },
        }),
      );
    }

    const requestedAt = this.deps.clock.now();
    const scheduledFor = addDays(requestedAt, this.deps.graceDays ?? ACCOUNT_DELETION_GRACE_DAYS);
    await this.deps.accounts.schedule({ actorId: input.actorId, requestedAt, scheduledFor });
    // If auth is unreachable here the schedule stays with its revocation pending: the job
    // retries it and holds the deletion back until it is confirmed.
    await revokeSessions(this.deps, input.actorId);
    return ok({ state: { kind: "scheduled", requestedAt, scheduledFor }, blockers: [] });
  }
}

/** Revokes every session through `apps/auth`, then records the confirmation. Idempotent. */
async function revokeSessions(
  deps: {
    readonly accounts: AccountDeletionRepository;
    readonly sessions: ActorSessionsPort;
    readonly clock: ClockPort;
  },
  actorId: ActorId,
): Promise<void> {
  await deps.sessions.revokeAll(actorId);
  await deps.accounts.markSessionsRevoked({ actorId, revokedAt: deps.clock.now() });
}

export class CancelAccountDeletionUseCase {
  constructor(
    private readonly accounts: AccountDeletionRepository,
    private readonly blockers: AccountDeletionBlockersPort,
  ) {}

  async execute(input: {
    readonly actorId: ActorId;
  }): Promise<Result<AccountDeletionStatus, AccountDeleted | AccountDeletionInProgress>> {
    // Classified from what the cancel itself saw: a request scheduling again right after it
    // is a new schedule, not a deletion in progress.
    if ((await this.accounts.cancel(input.actorId)) === "erasing") {
      return err(
        new AccountDeletionInProgress({
          code: "identity.account_deletion_in_progress",
          message: "The deletion already started and can no longer be cancelled",
        }),
      );
    }
    const [state, blockers] = await Promise.all([
      this.accounts.findState(input.actorId),
      this.blockers.listBlockers(input.actorId),
    ]);
    return visibleStatus(state, blockers);
  }
}

export interface ExecuteAccountDeletionResult {
  readonly deleted: number;
  /** Session revocations auth did not confirm this run; retried next run (ADR-0030). */
  readonly revocationsFailed: number;
  /** Accounts whose erasure failed this run; retried next run without stopping the others. */
  readonly erasuresFailed: number;
  /** Due accounts kept scheduled because a blocker appeared during the grace period. */
  readonly postponed: number;
}

/**
 * Run by the scheduled job (ADR-0030). It first retries session revocations that a request
 * could not confirm. Then, per due account:
 *
 * 1. Under the account row lock, check blockers and persist `markErasureStarted`: the point
 *    of no return. A cancel committed before it wins; a cancel after it is a no-op.
 * 2. Erase the auth-owned identity in `apps/auth` (idempotent, outside any DB lock).
 * 3. In one product transaction, mark `deleted_at` and clean up every context.
 *
 * A failure stops only that account. After step 1 it stays `erasing`; the next run resumes at step 2 without
 * re-checking blockers, because the account holder no longer has credentials to resolve them.
 */
export class ExecuteAccountDeletionUseCase {
  constructor(
    private readonly deps: {
      readonly accounts: AccountDeletionRepository;
      readonly blockers: AccountDeletionBlockersPort;
      readonly events: EventPublisherPort;
      readonly transaction: TransactionPort;
      readonly clock: ClockPort;
      readonly sessions: ActorSessionsPort;
      /** Erases auth-owned users, sessions and identity mappings through `apps/auth`. */
      readonly identityEraser: ActorIdentityEraserPort;
      /** Reports a failed erasure, which the run otherwise only counts. */
      readonly onErasureError?: (cause: unknown) => void;
      readonly batchSize?: number;
    },
  ) {}

  async execute(): Promise<ExecuteAccountDeletionResult> {
    const limit = this.deps.batchSize ?? 25;
    // One account auth cannot revoke stays pending (and out of deletion) without stopping
    // the others: its schedule is only held back by `lockForErasure`.
    let revocationsFailed = 0;
    for (const actorId of await this.deps.accounts.listPendingSessionRevocations({ limit })) {
      try {
        await revokeSessions(this.deps, actorId);
      } catch {
        revocationsFailed += 1;
      }
    }

    const now = this.deps.clock.now();
    const visited: ActorId[] = [];
    let deleted = 0;
    let postponed = 0;
    let erasuresFailed = 0;
    // Postponed accounts keep their old date, so they always come first: only attempted
    // erasures use up the batch, and the run reads past the rest.
    while (deleted + erasuresFailed < limit) {
      const due = await this.deps.accounts.listDue({
        now,
        limit: limit - deleted - erasuresFailed,
        exclude: visited,
      });
      if (due.length === 0) break;
      for (const actorId of due) {
        visited.push(actorId);
        try {
          const outcome = await this.deleteOne(actorId, now);
          if (outcome === "deleted") deleted += 1;
          if (outcome === "postponed") postponed += 1;
        } catch (cause) {
          erasuresFailed += 1;
          this.deps.onErasureError?.(cause);
        }
      }
    }
    return { deleted, postponed, revocationsFailed, erasuresFailed };
  }

  private async deleteOne(
    actorId: ActorId,
    now: Date,
  ): Promise<"deleted" | "postponed" | "skipped"> {
    const claim = await this.deps.transaction.runInTransaction(async () => {
      const progress = await this.deps.accounts.lockForErasure({ actorId, now });
      if (progress === "not-due") return "skipped";
      if (progress === "pending") {
        if ((await this.deps.blockers.listBlockers(actorId)).length > 0) return "postponed";
        await this.deps.accounts.markErasureStarted({ actorId, startedAt: now });
      }
      return "erase";
    });
    if (claim !== "erase") return claim;

    // Network I/O to `apps/auth` never runs while product row locks are held.
    await this.deps.identityEraser.eraseIdentity(actorId);

    return this.deps.transaction.runInTransaction(async () => {
      if ((await this.deps.accounts.lockForErasure({ actorId, now })) !== "erasing") {
        return "skipped";
      }
      if (!(await this.deps.accounts.anonymize({ actorId, deletedAt: now }))) return "skipped";
      const event: ActorDeletedEvent = {
        eventName: ACTOR_DELETED_EVENT,
        occurredAt: now.toISOString(),
        payload: { actorId },
      };
      await this.deps.events.publish(event);
      return "deleted";
    });
  }
}
