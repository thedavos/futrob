import type {
  OrganizationAuditReadQuery,
  OrganizationAuditSourcePort,
} from "@futrob/organizations";
import { redactOptionalAuditReason } from "@futrob/results";
import type { Pool } from "pg";
import {
  PostgresAuditSource,
  type AuditSqlBranch,
} from "@/adapters/persistence/postgres-audit-source.ts";

export const RESULTS_AUDIT_BRANCHES: readonly AuditSqlBranch[] = [
  {
    from: "official_selection_actions",
    actionPrefix: "results.",
    actionWhere: (action, addParam) => `action_type = ${addParam(action.slice("results.".length))}`,
    columns: {
      id: "'70:result:' || lpad(seq::text, 20, '0') || ':' || id",
      organizationId: "organization_id",
      competitionId: "competition_id",
      actorId: "actor_id",
      action: "'results.' || action_type",
      reason: "reason",
      occurredAt: "occurred_at",
      requestId: "command_key",
      objectType: "'encounter'::text",
      objectId: "encounter_id",
      objectLabel: null,
    },
  },
];

export class ResultsAuditSource implements OrganizationAuditSourcePort {
  private readonly source: PostgresAuditSource;

  constructor(pool: Pool) {
    this.source = new PostgresAuditSource(pool, RESULTS_AUDIT_BRANCHES);
  }

  supportsAction(action: string): boolean {
    return this.source.supportsAction(action);
  }

  supportsQuery(query: OrganizationAuditReadQuery): boolean {
    return this.source.supportsQuery(query);
  }

  async read(query: OrganizationAuditReadQuery) {
    const entries = await this.source.read(query);
    return entries.map((entry) => ({ ...entry, reason: redactOptionalAuditReason(entry.reason) }));
  }
}
