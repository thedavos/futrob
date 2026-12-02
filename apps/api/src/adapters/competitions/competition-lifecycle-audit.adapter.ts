import type {
  CompetitionLifecycleAuditEntry,
  CompetitionLifecycleAuditPort,
} from "@futrob/competitions";
import type { OrganizationOperationAuditRepository } from "@futrob/organizations";
import type { IdGeneratorPort } from "@futrob/shared-kernel";
import { currentRequestCorrelation } from "@/context/request-correlation.ts";

/** Audit action per lifecycle command; the action names the status the competition reached. */
export const COMPETITION_LIFECYCLE_AUDIT_ACTIONS = {
  pause: "competitions.paused",
  resume: "competitions.resumed",
  finish: "competitions.finished",
  archive: "competitions.archived",
  delete_draft: "competitions.draft_deleted",
} as const satisfies Record<CompetitionLifecycleAuditEntry["action"], string>;

/**
 * Writes lifecycle changes to `organization_operation_audit`. A deleted draft keeps its id as the
 * object but leaves `competition_id` empty: that foreign key cascades and would erase the entry.
 */
export class CompetitionLifecycleOperationAudit implements CompetitionLifecycleAuditPort {
  constructor(
    private readonly deps: {
      readonly operations: OrganizationOperationAuditRepository;
      readonly ids: IdGeneratorPort;
    },
  ) {}

  async record(entry: CompetitionLifecycleAuditEntry): Promise<void> {
    await this.deps.operations.append({
      id: `competition-lifecycle:${this.deps.ids.generate()}`,
      organizationId: entry.organizationId,
      competitionId: entry.to === "deleted" ? null : entry.competitionId,
      actorId: entry.actorId,
      action: COMPETITION_LIFECYCLE_AUDIT_ACTIONS[entry.action],
      reason: entry.reason,
      occurredAt: entry.occurredAt,
      requestId: currentRequestCorrelation()?.requestId ?? null,
      object: {
        type: "competition",
        id: entry.competitionId,
        label: entry.competitionName,
        href: null,
      },
    });
  }
}
