import type {
  ActorId,
  CompetitionId,
  EncounterId,
  OrganizationId,
  TeamId,
} from "@futrob/shared-kernel";
import type { ExternalReference } from "@futrob/game-data";
import type {
  AdministrativeResultKind,
  AdministrativeResultOrigin,
  OfficialResultSlotSource,
} from "./official-result.ts";
import type { IntegrityFlag } from "../policies/integrity-flags.ts";
import type { SelectionStatus } from "../value-objects/selection-status.ts";

export type ConfirmationActionType =
  | "proposed"
  | "confirmed"
  | "approved"
  | "integrity_review_required"
  | "rejected"
  | "alternative_proposed"
  | "dispute_opened"
  | "review_started"
  | "dispute_resolved_approved"
  | "returned_to_selection"
  | "voided"
  | "reference_reuse_rejected"
  | "legacy_review_required"
  | "confirmation_expired"
  | "administrative_result_approved";

/** Who acted: a Team representative, an operator with `results.approve`, or the system. */
export type ConfirmationCapacity = "team" | "operator" | "system";

export interface ConfirmationActionDetails {
  readonly confirmationDeadline?: string;
  readonly processedAt?: string;
  readonly integrityFlags?: readonly IntegrityFlag[];
  /** Flags an operator accepted explicitly when approving. */
  readonly acknowledgedFlags?: readonly IntegrityFlag[];
  readonly conflictingReference?: ExternalReference;
  readonly selectedProposalId?: string;
  /** Dispute this action opened, advanced or closed. */
  readonly disputeId?: string;
  /** What an operator decided when recording an administrative result (#356). */
  readonly administrative?: AdministrativeActionDetails;
}

export interface AdministrativeActionDetails {
  readonly kind: AdministrativeResultKind;
  readonly winningTeamId: TeamId | null;
  /** Source of each slot in slot order. */
  readonly slotSources: readonly OfficialResultSlotSource[];
  readonly origin: AdministrativeResultOrigin | null;
  /** Negotiation round the result closed, so a replay reports it as it was. */
  readonly round: number;
}

/**
 * Append-only audit entry. A command that changes several statuses writes one
 * entry per step (e.g. `confirmed` then `approved`) sharing the command key.
 */
export interface ConfirmationAction {
  readonly id: string;
  /** Null only for an attempt that never produced a selection. */
  readonly selectionId: string | null;
  readonly proposalId: string | null;
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
  readonly encounterId: EncounterId;
  readonly type: ConfirmationActionType;
  readonly fromStatus: SelectionStatus | null;
  readonly toStatus: SelectionStatus | null;
  readonly versionBefore: number;
  readonly versionAfter: number;
  readonly actorId: ActorId;
  readonly teamId: TeamId | null;
  readonly capacity: ConfirmationCapacity;
  readonly reason: string | null;
  readonly commandKey: string | null;
  readonly requestFingerprint: string | null;
  readonly officialResultId: string | null;
  readonly details: ConfirmationActionDetails | null;
  readonly occurredAt: Date;
}
