import type { CompetitionMembershipRepository } from "@futrob/competitions";
import type { MembershipRepository, StaffSeatHoldersPort } from "@futrob/organizations";
import type { ActorId, OrganizationId } from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";

/** Serializes one organization's staff admissions until the admitting transaction ends. */
export interface StaffSeatAdmissionLock {
  lock(organizationId: OrganizationId): Promise<void>;
}

export class PostgresStaffSeatAdmissionLock implements StaffSeatAdmissionLock {
  constructor(private readonly pool: Pool) {}

  async lock(organizationId: OrganizationId): Promise<void> {
    await getPgExecutor(this.pool).query(
      `SELECT pg_advisory_xact_lock(hashtextextended('staff-seats:' || $1, 0))`,
      [organizationId],
    );
  }
}

/** Process-local development store: it has no transactions, so admissions are not serialized. */
export const UNSERIALIZED_STAFF_SEAT_ADMISSIONS: StaffSeatAdmissionLock = {
  lock: async () => undefined,
};

/**
 * Seat holders span organization organizers and staff and competition staff, which two
 * contexts own. An actor holding several of those roles takes one seat.
 */
export class StaffSeatHoldersBridge implements StaffSeatHoldersPort {
  constructor(
    private readonly deps: {
      readonly admissions: StaffSeatAdmissionLock;
      readonly organizationMemberships: Pick<MembershipRepository, "listActorIdsByRole">;
      readonly competitionMemberships: Pick<CompetitionMembershipRepository, "listActorIdsByRole">;
    },
  ) {}

  lockForAdmission(organizationId: OrganizationId): Promise<void> {
    return this.deps.admissions.lock(organizationId);
  }

  async listHolders(organizationId: OrganizationId): Promise<ReadonlySet<ActorId>> {
    const holders = await Promise.all([
      this.deps.organizationMemberships.listActorIdsByRole(organizationId, "organizer"),
      this.deps.organizationMemberships.listActorIdsByRole(organizationId, "staff"),
      this.deps.competitionMemberships.listActorIdsByRole(organizationId, "staff"),
    ]);
    return new Set(holders.flat());
  }
}
