import type { ActorId, OrganizationId } from "@futrob/shared-kernel";

/** A refusal the owning organization reports, such as its plan being out of staff seats. */
export interface CompetitionStaffSeatRefusal {
  readonly _tag: string;
  readonly code: string;
  readonly message: string;
}

/**
 * Competition staff hold one of the owning organization's staff seats, which this context
 * cannot count. `refusal` takes the seat lock itself; `lockForAdmission` lets a caller take
 * it before its actor locks, as on every admission path.
 */
export interface CompetitionStaffSeatPort {
  lockForAdmission(organizationId: OrganizationId): Promise<void>;
  refusal(
    organizationId: OrganizationId,
    actorId: ActorId,
  ): Promise<CompetitionStaffSeatRefusal | null>;
}
