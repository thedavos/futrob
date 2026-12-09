import type { AuditSqlBranch } from "@/adapters/persistence/postgres-audit-source.ts";

export const GAME_DATA_AUDIT_BRANCHES: readonly AuditSqlBranch[] = [
  {
    from: "provider_sync_jobs",
    actions: ["game_data.sync_queued"],
    columns: {
      id: "'07:sync-queued:' || id",
      organizationId: "organization_id",
      competitionId: null,
      actorId: null,
      action: "'game_data.sync_queued'::text",
      reason: null,
      occurredAt: "created_at",
      requestId: "request_id",
      objectType: "'sync_job'::text",
      objectId: "id",
      objectLabel: null,
    },
  },
  {
    from: "provider_sync_jobs",
    baseWhere: "status = 'succeeded'",
    actions: ["game_data.sync_completed"],
    columns: {
      id: "'08:sync-completed:' || id",
      organizationId: "organization_id",
      competitionId: null,
      actorId: null,
      action: "'game_data.sync_completed'::text",
      reason: null,
      occurredAt: "completed_at",
      requestId: "request_id",
      objectType: "'sync_job'::text",
      objectId: "id",
      objectLabel: null,
    },
  },
];
