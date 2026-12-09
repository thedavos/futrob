import type { AuditSqlBranch } from "@/adapters/persistence/postgres-audit-source.ts";

export const TEAM_AUDIT_BRANCHES: readonly AuditSqlBranch[] = [
  {
    from: "teams",
    actions: ["teams.created"],
    columns: {
      id: "'03:team:' || id",
      organizationId: "organization_id",
      competitionId: null,
      actorId: "created_by_actor_id",
      action: "'teams.created'::text",
      reason: null,
      occurredAt: "created_at",
      requestId: null,
      objectType: "'team'::text",
      objectId: "id",
      objectLabel: "name",
    },
  },
];
