import type { AuditSqlBranch } from "@/adapters/persistence/postgres-audit-source.ts";

export const ORGANIZATION_CREATED_AUDIT_BRANCH: AuditSqlBranch = {
  from: "organizations",
  actions: ["organizations.created"],
  columns: {
    id: "'01:organization:' || id",
    organizationId: "id",
    competitionId: null,
    actorId: "created_by_actor_id",
    action: "'organizations.created'::text",
    reason: null,
    occurredAt: "created_at",
    requestId: null,
    objectType: "'organization'::text",
    objectId: "id",
    objectLabel: "name",
  },
};

export function createOrganizationOperationAuditBranch(exclusions: {
  readonly excludedActions: readonly string[];
  readonly excludedActionPrefixes: readonly string[];
}): AuditSqlBranch {
  return {
    from: "organization_operation_audit",
    excludedActions: exclusions.excludedActions,
    excludedActionPrefixes: exclusions.excludedActionPrefixes,
    columns: {
      id: "'60:operation:' || id",
      organizationId: "organization_id",
      competitionId: "competition_id",
      actorId: "actor_id",
      action: "action",
      reason: "reason",
      occurredAt: "occurred_at",
      requestId: "request_id",
      objectType: "object_type",
      objectId: "object_id",
      objectLabel: "object_label",
    },
  };
}
