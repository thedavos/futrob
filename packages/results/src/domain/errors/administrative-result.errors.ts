import { TaggedError } from "@futrob/shared-kernel";
import type { AdministrativeResultIssue } from "../policies/administrative-result.ts";
import type {
  EncounterNotFound,
  CandidateNotAssociated,
  CapturedSlotMismatch,
} from "./select-official-matches.errors.ts";
import type {
  OfficialResultForbidden,
  ProviderMatchSnapshotMissing,
} from "./official-result.errors.ts";
import type {
  CommandKeyReused,
  IntegrityFlagsNotAcknowledged,
  ReasonRequired,
  ReferenceAlreadyClaimed,
  SelectionAlreadyApproved,
  SelectionStateConflict,
  SelectionVersionConflict,
} from "./official-selection.errors.ts";

/** The slots, score or winner do not fit the Encounter or the kind of decision. */
export class AdministrativeResultInvalid extends TaggedError("AdministrativeResultInvalid")<{
  code: "results.administrative_result_invalid";
  message: string;
  issue: AdministrativeResultIssue;
}> {}

/** The operator must explicitly confirm an administrative result before it is applied. */
export class AdministrativeConfirmationRequired extends TaggedError(
  "AdministrativeConfirmationRequired",
)<{
  code: "results.administrative_confirmation_required";
  message: string;
}> {}

/**
 * The referenced reschedule or sanction does not back this decision. It is reported the same
 * way when the origin belongs to another Encounter or organization, so its existence leaks
 * nothing.
 */
export class AdministrativeOriginMismatch extends TaggedError("AdministrativeOriginMismatch")<{
  code: "results.administrative_origin_mismatch";
  message: string;
}> {}

export type RecordAdministrativeOfficialResultError =
  | EncounterNotFound
  | OfficialResultForbidden
  | ReasonRequired
  | AdministrativeConfirmationRequired
  | AdministrativeResultInvalid
  | AdministrativeOriginMismatch
  | SelectionVersionConflict
  | SelectionStateConflict
  | SelectionAlreadyApproved
  | CommandKeyReused
  | CapturedSlotMismatch
  | CandidateNotAssociated
  | ProviderMatchSnapshotMissing
  | IntegrityFlagsNotAcknowledged
  | ReferenceAlreadyClaimed;
