import type { ActorId } from "@futrob/shared-kernel";
import type {
  AccountDeletionBlocker,
  AccountDeletionState,
} from "../value-objects/account-deletion.ts";

export interface AccountDeletionRepository {
  /** An actor this repository has never seen is `active`. */
  findState(actorId: ActorId): Promise<AccountDeletionState>;
  schedule(input: {
    readonly actorId: ActorId;
    readonly requestedAt: Date;
    readonly scheduledFor: Date;
  }): Promise<void>;
  /**
   * Clears a schedule whose erasure has not started, reporting what this call observed:
   * `cancelled`, `erasing` (the job already persisted `markErasureStarted`, so the deletion
   * will finish) or `not-scheduled` (active or deleted; nothing changed).
   */
  cancel(actorId: ActorId): Promise<"cancelled" | "erasing" | "not-scheduled">;
  listDue(input: { readonly now: Date; readonly limit: number }): Promise<readonly ActorId[]>;
  /**
   * Locks the account row for the rest of the transaction and reports how far its deletion got:
   * `not-due` (active, cancelled, not yet due, or sessions not yet revoked), `pending` (due and
   * eligible, erasure not started) or `erasing` (the point of no return was persisted).
   */
  lockForErasure(input: {
    readonly actorId: ActorId;
    readonly now: Date;
  }): Promise<"not-due" | "pending" | "erasing">;
  /** Persists the point of no return before auth-owned credentials are erased. */
  markErasureStarted(input: { readonly actorId: ActorId; readonly startedAt: Date }): Promise<void>;
  /** Records that every session of a scheduled account was revoked through `apps/auth`. */
  markSessionsRevoked(input: {
    readonly actorId: ActorId;
    readonly revokedAt: Date;
  }): Promise<void>;
  /** Scheduled accounts whose session revocation has not been confirmed yet. */
  listPendingSessionRevocations(input: { readonly limit: number }): Promise<readonly ActorId[]>;
  /**
   * Removes the credentials, sessions and identity data the identity context owns, and marks
   * the actor deleted. Other contexts react to `identity.actor-deleted`.
   * Returns `false`, changing nothing, when the account is no longer due (cancelled meanwhile).
   */
  anonymize(input: { readonly actorId: ActorId; readonly deletedAt: Date }): Promise<boolean>;
}

/** Signs the actor out everywhere: cookie and bearer sessions stop working at once. */
export interface ActorSessionsPort {
  revokeAll(actorId: ActorId): Promise<void>;
}

/**
 * Erases provider credentials, sessions and identity subject mappings owned by `apps/auth`.
 * Must be idempotent so retries after a partial failure converge safely.
 */
export interface ActorIdentityEraserPort {
  eraseIdentity(actorId: ActorId): Promise<void>;
}

export interface CredentialVerifierPort {
  verifyPassword(input: { readonly actorId: ActorId; readonly password: string }): Promise<boolean>;
}

/** Answered by the contexts that own organizers and captains, bridged in the product API. */
export interface AccountDeletionBlockersPort {
  listBlockers(actorId: ActorId): Promise<readonly AccountDeletionBlocker[]>;
}
