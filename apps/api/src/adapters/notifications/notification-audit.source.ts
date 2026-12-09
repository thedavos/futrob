import type { AuditSqlBranch } from "@/adapters/persistence/postgres-audit-source.ts";

export const NOTIFICATION_AUDIT_BRANCHES: readonly AuditSqlBranch[] = [
  {
    from: "activity_entries",
    baseWhere: "kind = 'competition_published' AND audience = 'organization'",
    actions: ["competitions.published"],
    columns: {
      id: "'06:publication:' || id",
      organizationId: "organization_id",
      competitionId: "competition_id",
      actorId: "actor_id",
      action: "'competitions.published'::text",
      reason: null,
      occurredAt: "opened_at",
      requestId: null,
      objectType: "'competition'::text",
      objectId: "resource_id",
      objectLabel: "subject->>'competitionName'",
    },
  },
  {
    from: "activity_entries",
    baseWhere: "kind = 'competition_entry' AND audience = 'organization'",
    actions: ["competitions.entry_registered"],
    columns: {
      id: "'04:entry:' || source_id",
      organizationId: "organization_id",
      competitionId: "competition_id",
      actorId: "actor_id",
      action: "'competitions.entry_registered'::text",
      reason: null,
      occurredAt: "opened_at",
      requestId: null,
      objectType: "'competition'::text",
      objectId: "resource_id",
      objectLabel: "subject->>'teamName'",
    },
  },
  {
    from: "activity_entries",
    baseWhere:
      "kind = 'organizer_decision' AND audience = 'organization' AND subject->>'outcome' IN ('entry_approved', 'entry_rejected')",
    actions: ["competitions.entry_approved", "competitions.entry_rejected"],
    actionWhere: (action) =>
      action === "competitions.entry_approved"
        ? "subject->>'outcome' = 'entry_approved'"
        : "subject->>'outcome' = 'entry_rejected'",
    columns: {
      id: "'05:entry-decision:' || source_id",
      organizationId: "organization_id",
      competitionId: "competition_id",
      actorId: "actor_id",
      action: "'competitions.' || (subject->>'outcome')",
      reason: null,
      occurredAt: "opened_at",
      requestId: null,
      objectType: "'competition'::text",
      objectId: "resource_id",
      objectLabel: "subject->>'teamName'",
    },
  },
];
