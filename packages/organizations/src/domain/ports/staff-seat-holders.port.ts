import type { ActorId, OrganizationId } from "@futrob/shared-kernel";

/**
 * The people who occupy the organization's staff seats: its organizers and staff plus
 * the staff of any of its competitions, each counted once. Implemented by the deployable,
 * which can read competition memberships that this context does not own.
 */
export interface StaffSeatHoldersPort {
  /** Serializes admissions within the caller's transaction until it ends. */
  lockForAdmission(organizationId: OrganizationId): Promise<void>;
  listHolders(organizationId: OrganizationId): Promise<ReadonlySet<ActorId>>;
}
