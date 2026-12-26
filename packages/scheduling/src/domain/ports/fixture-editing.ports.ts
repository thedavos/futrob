import type { ActorId, CompetitionId, EncounterId, OrganizationId } from "@futrob/shared-kernel";
import type { FixtureEncounter } from "../entities/fixture-plan.ts";
import type { RescheduleScope } from "../value-objects/reschedule-scope.ts";

export interface FixtureEncounterEditGuardPort {
  canEdit(input: {
    readonly organizationId: OrganizationId;
    readonly competitionId: CompetitionId;
    readonly encounterId: EncounterId;
  }): Promise<boolean>;
}

export interface ScheduleChangeRequestEditGuardPort {
  canRequestScheduleChange(input: {
    readonly organizationId: OrganizationId;
    readonly competitionId: CompetitionId;
    readonly encounterId: EncounterId;
    readonly scope: RescheduleScope;
  }): Promise<boolean>;
  /** The given scopes `canRequestScheduleChange` would allow, in the given order, from one read. */
  editableScopes(input: {
    readonly organizationId: OrganizationId;
    readonly competitionId: CompetitionId;
    readonly encounterId: EncounterId;
    readonly scopes: readonly RescheduleScope[];
  }): Promise<readonly RescheduleScope[]>;
}

export interface FixtureOccupancyGuardPort {
  hasApprovedOfficialResult(encounterIds: readonly EncounterId[]): Promise<boolean>;
}

/** What the organizer did to the Encounter: a free edit or a tie decision on one slot (#357). */
export type FixtureAuditAction = "edit" | "tie_resolved" | "tie_cleared";

export interface FixtureAuditEntry {
  readonly action: FixtureAuditAction;
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
  readonly fixturePlanId: string;
  readonly encounterId: EncounterId;
  readonly actorId: ActorId;
  readonly requestId: string;
  readonly reason: string;
  readonly occurredAt: Date;
  readonly before: FixtureEncounter;
  readonly after: FixtureEncounter;
}

export interface FixtureAuditPort {
  findByRequestId(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
    requestId: string,
  ): Promise<FixtureAuditEntry | null>;
  append(entry: FixtureAuditEntry): Promise<void>;
}
