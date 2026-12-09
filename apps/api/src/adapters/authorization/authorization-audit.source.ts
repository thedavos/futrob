import type { AuditSqlBranch } from "@/adapters/persistence/postgres-audit-source.ts";

export const AUTHORIZATION_AUDIT_BRANCHES: readonly AuditSqlBranch[] = [
  {
    from: "authorization_audit_log",
    baseWhere: "organization_id IS NOT NULL",
    actionPrefix: "authorization.",
    columns: {
      id: "'90:authorization:' || id",
      organizationId: "organization_id",
      competitionId: "CASE WHEN scope_type = 'competition' THEN scope_id ELSE NULL END",
      actorId: "actor_id",
      action: "action",
      reason: "reason",
      occurredAt: "created_at",
      requestId: null,
      objectType: "'actor'::text",
      objectId: "target_actor_id",
      objectLabel: null,
    },
  },
];
