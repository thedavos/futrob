import { err, ok, type ActorId, type OrganizationId, type Result } from "@futrob/shared-kernel";
import { OrganizationStaffLimitReached } from "../domain/errors/staff-seat.errors.ts";
import type { StaffSeatHoldersPort } from "../domain/ports/staff-seat-holders.port.ts";
import type { StaffSeatLimitPort } from "../domain/ports/staff-seat-limit.port.ts";
import type { OrgMembershipRole } from "../domain/value-objects/organization-membership-role.ts";

export interface StaffSeatDependencies {
  readonly staffSeats: StaffSeatLimitPort;
  readonly staffSeatHolders: StaffSeatHoldersPort;
}

export function occupiesStaffSeat(role: OrgMembershipRole): boolean {
  return role === "organizer" || role === "staff";
}

/**
 * Null when `candidate` may take a staff seat: the plan is unlimited, the candidate
 * already holds a seat, or a seat is free. Without a candidate (an invitation not yet
 * redeemed) it only asks whether a seat is free. Callers run it inside the transaction
 * that writes the admission, so the lock holds until that write commits.
 */
export async function staffSeatError(
  deps: StaffSeatDependencies,
  organizationId: OrganizationId,
  candidate?: ActorId,
): Promise<OrganizationStaffLimitReached | null> {
  const max = await deps.staffSeats.staffSeatLimit(organizationId);
  if (max === null) return null;
  await deps.staffSeatHolders.lockForAdmission(organizationId);
  const holders = await deps.staffSeatHolders.listHolders(organizationId);
  if (candidate && holders.has(candidate)) return null;
  if (holders.size < max) return null;
  return new OrganizationStaffLimitReached({
    code: "organizations.staff_limit_reached",
    message: `The organization's plan allows ${max} staff members`,
    max,
  });
}

/** For admissions another context writes, such as making someone staff of a competition. */
export class CheckStaffSeatUseCase {
  constructor(private readonly deps: StaffSeatDependencies) {}

  async execute(input: {
    readonly organizationId: OrganizationId;
    readonly candidateActorId: ActorId;
  }): Promise<Result<void, OrganizationStaffLimitReached>> {
    const error = await staffSeatError(this.deps, input.organizationId, input.candidateActorId);
    return error ? err(error) : ok(undefined);
  }
}
