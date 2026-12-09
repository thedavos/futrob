import type { FixtureAuditAction } from "@futrob/scheduling";
import type { AuditSqlBranch } from "@/adapters/persistence/postgres-audit-source.ts";

/** Organization audit action of each fixture audit row; SCHEDULING_AUDIT_BRANCHES maps the same. */
export const FIXTURE_AUDIT_ACTIONS = {
  edit: "scheduling.encounter_edited",
  tie_resolved: "scheduling.fixture_tie_resolved",
  tie_cleared: "scheduling.fixture_tie_cleared",
} as const satisfies Readonly<Record<FixtureAuditAction, string>>;

export const SCHEDULING_AUDIT_BRANCHES: readonly AuditSqlBranch[] = [
  {
    from: "fixture_encounter_audit",
    actions: Object.values(FIXTURE_AUDIT_ACTIONS),
    actionWhere: (action) => {
      if (action === FIXTURE_AUDIT_ACTIONS.tie_resolved) return "action = 'tie_resolved'";
      if (action === FIXTURE_AUDIT_ACTIONS.tie_cleared) return "action = 'tie_cleared'";
      return "action NOT IN ('tie_resolved', 'tie_cleared')";
    },
    columns: {
      id: "'61:fixture-edit:' || lpad(id::text, 20, '0')",
      organizationId: "organization_id",
      competitionId: "competition_id",
      actorId: "actor_id",
      action:
        "CASE action WHEN 'tie_resolved' THEN 'scheduling.fixture_tie_resolved' WHEN 'tie_cleared' THEN 'scheduling.fixture_tie_cleared' ELSE 'scheduling.encounter_edited' END",
      reason: "reason",
      occurredAt: "occurred_at",
      requestId: "request_id",
      objectType: "'encounter'::text",
      objectId: "encounter_id",
      objectLabel: null,
    },
  },
  {
    from: "swiss_round_actions",
    actions: ["scheduling.team_withdrawn", "scheduling.round_closed"],
    actionWhere: (action) =>
      action === "scheduling.team_withdrawn" ? "kind = 'withdraw'" : "kind <> 'withdraw'",
    columns: {
      id: "'62:swiss:' || id",
      organizationId: "organization_id",
      competitionId: "competition_id",
      actorId: "actor_id",
      action:
        "CASE WHEN kind = 'withdraw' THEN 'scheduling.team_withdrawn' ELSE 'scheduling.round_closed' END",
      reason: "reason",
      occurredAt: "occurred_at",
      requestId: "request_id",
      objectType: "CASE WHEN kind = 'withdraw' THEN 'team' ELSE 'fixture' END",
      objectId: "CASE WHEN kind = 'withdraw' THEN team_id ELSE fixture_plan_id END",
      objectLabel: null,
    },
  },
];
