import type { ActorId, CompetitionId, OrganizationId } from "@futrob/shared-kernel";
import type { CompetitionStatus } from "../entities/competition.ts";
import type {
  CompetitionLifecycleAction,
  CompetitionLifecycleTarget,
} from "../policies/competition-lifecycle.ts";

/**
 * Serializes, per organization, the plan-quota check with the writes that change how many
 * active competitions it has. The adapter must hold the lock until the caller's transaction ends.
 */
export interface CompetitionQuotaLockPort {
  runExclusive<T>(organizationId: OrganizationId, operation: () => Promise<T>): Promise<T>;
}

/** Encounters of the active fixture whose result is not official yet. Bridged by the deployable. */
export interface CompetitionEncounterProgressPort {
  countUnofficialEncounters(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
  ): Promise<number>;
}

export interface CompetitionLifecycleAuditEntry {
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
  readonly competitionName: string;
  readonly actorId: ActorId;
  readonly action: CompetitionLifecycleAction;
  readonly from: CompetitionStatus;
  readonly to: CompetitionLifecycleTarget;
  readonly reason: string | null;
  readonly occurredAt: Date;
}

/** Appends a lifecycle change to the organization's audit inside the caller's transaction. */
export interface CompetitionLifecycleAuditPort {
  record(entry: CompetitionLifecycleAuditEntry): Promise<void>;
}
