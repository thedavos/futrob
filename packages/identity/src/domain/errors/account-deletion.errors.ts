import { TaggedError } from "@futrob/shared-kernel";
import type { AccountDeletionBlocker } from "../value-objects/account-deletion.ts";

export class AccountReauthenticationFailed extends TaggedError("AccountReauthenticationFailed")<{
  code: "identity.reauthentication_failed";
  message: string;
}> {}

export class AccountDeletionBlocked extends TaggedError("AccountDeletionBlocked")<{
  code: "identity.account_deletion_blocked";
  message: string;
  /** Sent as the wire `details` of the 409 so clients can explain the next step. */
  details: { blockers: readonly AccountDeletionBlocker[] };
}> {}

/**
 * The job already passed the point of no return: credentials are being erased and the
 * deletion will finish, so it can no longer be cancelled (ADR-0030).
 */
export class AccountDeletionInProgress extends TaggedError("AccountDeletionInProgress")<{
  code: "identity.account_deletion_in_progress";
  message: string;
}> {}

/** The account was deleted: nothing about it can be read or changed any more (ADR-0030). */
export class AccountDeleted extends TaggedError("AccountDeleted")<{
  code: "identity.account_deleted";
  message: string;
}> {}

/** The signed-out verification token is missing, expired, unknown, or already consumed. */
export class PublicAccountDeletionTokenInvalid extends TaggedError(
  "PublicAccountDeletionTokenInvalid",
)<{
  code: "identity.account_deletion_token_invalid";
  message: string;
}> {}
