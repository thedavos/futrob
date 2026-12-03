import type { ActorId, EncounterId, OrganizationId, TeamId } from "@futrob/shared-kernel";
import type {
  AdministrativeResultKind,
  AdministrativeResultOrigin,
} from "../../domain/entities/official-result.ts";
import type { AdministrativeSlotInput } from "../../domain/policies/administrative-result.ts";

export interface RecordAdministrativeOfficialResultInput {
  readonly actorId: ActorId;
  readonly organizationId: OrganizationId;
  readonly encounterId: EncounterId;
  /** Selection version the operator read; `0` when the Encounter has no selection yet. */
  readonly expectedVersion: number;
  readonly commandKey: string;
  readonly kind: AdministrativeResultKind;
  /** Required for a walkover or an administrative defeat; null for a manual result. */
  readonly winningTeamId: TeamId | null;
  /** One entry per official slot: an EA match or a score oriented to the Encounter. */
  readonly slots: readonly AdministrativeSlotInput[];
  /** Justification, kept in the audit and never shown publicly. */
  readonly reason: string;
  /** The operator's explicit confirmation that the decision is final. */
  readonly confirmed: boolean;
  /** Required to approve EA matches with blocking integrity flags. */
  readonly acknowledgeIntegrityFlags?: boolean;
  /** Reschedule or sanction the decision carries out, when there is one. */
  readonly origin?: AdministrativeResultOrigin | null;
}
