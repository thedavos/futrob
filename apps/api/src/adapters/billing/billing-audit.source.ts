import type { AuditSqlBranch } from "@/adapters/persistence/postgres-audit-source.ts";

export const BILLING_AUDIT_BRANCHES: readonly AuditSqlBranch[] = [
  {
    from: "billing_plan_changes",
    baseWhere: "subject_type = 'organization'",
    actions: ["billing.plan_changed"],
    columns: {
      id: "'93:billing:' || id",
      organizationId: "organization_id",
      competitionId: null,
      actorId: "changed_by_actor_id",
      action: "'billing.plan_changed'::text",
      reason: "reason",
      occurredAt: "occurred_at",
      requestId: null,
      objectType: "'billing'::text",
      objectId: "organization_id",
      objectLabel: "after_json->>'planKey'",
    },
  },
];
