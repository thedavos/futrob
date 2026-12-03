import type { EncounterId, OrganizationId } from "@futrob/shared-kernel";

/**
 * Where a schedule change came from: an accepted negotiated request (#122) or an organizer's
 * direct fixture edit (#360). Each source keeps its own records and acknowledgements.
 */
export type ScheduleChangeSource = "negotiated" | "fixture_edit";

/** An applied schedule change as the recalculation handoff exposes it. */
export interface AppliedScheduleChange {
  readonly source: ScheduleChangeSource;
  /** Unique within its `source`. */
  readonly applicationId: string;
  /** The negotiated request, or the fixture edit request, that applied the change. */
  readonly requestId: string;
  readonly organizationId: OrganizationId;
  readonly encounterId: EncounterId;
  readonly appliedAt: Date;
}

/**
 * Durable handoff of applied schedule changes across every organization and source. Each
 * consumer acknowledges what it handled. Nothing depends on commit order: a change whose
 * transaction commits late is listed as soon as it is visible.
 */
export interface ScheduleChangeApplicationFeedPort {
  /** Changes `consumer` has not acknowledged, oldest `appliedAt` first. */
  listUnacknowledged(input: {
    readonly consumer: string;
    readonly limit: number;
  }): Promise<readonly AppliedScheduleChange[]>;
  /** Acknowledging the same change again keeps the first acknowledgement. */
  acknowledge(input: {
    readonly consumer: string;
    readonly source: ScheduleChangeSource;
    readonly applicationId: string;
    readonly acknowledgedAt: Date;
  }): Promise<void>;
}
