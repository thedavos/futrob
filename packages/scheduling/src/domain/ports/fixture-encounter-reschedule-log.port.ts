import type { ActorId, CompetitionId, EncounterId, OrganizationId } from "@futrob/shared-kernel";

/** An organizer's direct change of an Encounter's start from the fixture (#360). */
export interface FixtureEncounterReschedule {
  readonly id: string;
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
  readonly fixturePlanId: string;
  readonly encounterId: EncounterId;
  /** The fixture edit request that moved the Encounter; one record per request. */
  readonly requestId: string;
  readonly appliedBy: ActorId;
  readonly previousStartAt: Date;
  readonly appliedStartAt: Date;
  readonly appliedAt: Date;
}

/**
 * Append-only record of direct fixture reschedules. It is written in the edit's transaction
 * and feeds the same recalculation handoff as negotiated changes
 * (`ScheduleChangeApplicationFeedPort`), so a crash after the commit still recalculates.
 */
export interface FixtureEncounterRescheduleLogPort {
  record(reschedule: FixtureEncounterReschedule): Promise<void>;
}
