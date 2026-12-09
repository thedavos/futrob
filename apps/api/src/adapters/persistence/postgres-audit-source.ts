import type {
  OrganizationAuditEntry,
  OrganizationAuditReadQuery,
  OrganizationAuditSourcePort,
} from "@futrob/organizations";
import { asActorId, asCompetitionId, asOrganizationId } from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { z } from "zod";
import { auditObjectHref } from "@/application/organizations/audit-object-href.ts";
import { getPgExecutor } from "./pg-transaction.ts";

const rowSchema = z.object({
  id: z.string(),
  organization_id: z.string(),
  competition_id: z.string().nullable(),
  actor_id: z.string().nullable(),
  action: z.string(),
  reason: z.string().nullable(),
  occurred_at: z.date(),
  request_id: z.string().nullable(),
  object_type: z.string(),
  object_id: z.string(),
  object_label: z.string().nullable(),
  object_href: z.string().nullable(),
});

export type AuditSqlParam = string | number | Date | readonly string[];

export interface AuditSqlBranch {
  readonly from: string;
  readonly baseWhere?: string;
  /** Exact action literals this branch emits. */
  readonly actions?: readonly string[];
  /** Action prefix this branch emits (e.g. `"results."`, `"authorization."`). */
  readonly actionPrefix?: string;
  /**
   * Optional raw-column predicate for `query.action` on multi-action branches.
   * Return `null` when no extra SQL filter is needed.
   */
  readonly actionWhere?: (
    action: string,
    addParam: (value: AuditSqlParam) => string,
  ) => string | null;
  /** Actions or prefixes owned exclusively by other dedicated sources. */
  readonly excludedActions?: readonly string[];
  readonly excludedActionPrefixes?: readonly string[];
  readonly columns: {
    readonly id: string;
    readonly organizationId: string;
    readonly competitionId: string | null;
    readonly actorId: string | null;
    readonly action: string;
    readonly reason: string | null;
    /** Original timestamp column expression so range/cursor predicates hit table indexes. */
    readonly occurredAt: string;
    readonly requestId: string | null;
    readonly objectType: string;
    readonly objectId: string;
    readonly objectLabel: string | null;
  };
}

export function branchMatchesAction(branch: AuditSqlBranch, action: string): boolean {
  if (branch.actions !== undefined) {
    return branch.actions.includes(action);
  }
  if (branch.actionPrefix !== undefined) {
    return action.startsWith(branch.actionPrefix);
  }
  if (branch.excludedActions?.includes(action)) {
    return false;
  }
  if (branch.excludedActionPrefixes?.some((prefix) => action.startsWith(prefix))) {
    return false;
  }
  return true;
}

export function branchMatchesQuery(
  branch: AuditSqlBranch,
  query: OrganizationAuditReadQuery,
): boolean {
  if (query.action !== undefined && !branchMatchesAction(branch, query.action)) {
    return false;
  }
  if (query.competitionId !== undefined) {
    if (branch.columns.competitionId === null) return false;
    if (!query.accessibleCompetitionIds.includes(query.competitionId)) return false;
  }
  if (query.actorId !== undefined && branch.columns.actorId === null) {
    return false;
  }
  return true;
}

/**
 * Builds an index-friendly SQL query that pushes range and cursor bounds onto each branch's
 * original timestamp column while preserving exact `(date_trunc('milliseconds', occurred_at), id)`
 * cursor ordering without skipping rows sharing a millisecond.
 */
export function buildPostgresAuditQuery(
  branches: readonly AuditSqlBranch[],
  query: OrganizationAuditReadQuery,
): { readonly text: string; readonly values: AuditSqlParam[] } | null {
  const activeBranches = branches.filter((branch) => branchMatchesQuery(branch, query));
  if (activeBranches.length === 0) return null;

  const values: AuditSqlParam[] = [];
  const addParam = (value: AuditSqlParam): string => `$${values.push(value)}`;

  const orgParam = addParam(query.organizationId);
  const limitParam = addParam(query.limit + 1);
  const competitionParam = query.competitionId !== undefined ? addParam(query.competitionId) : null;
  const accessibleParam =
    query.competitionId === undefined &&
    activeBranches.some((branch) => branch.columns.competitionId !== null)
      ? addParam(query.accessibleCompetitionIds)
      : null;
  const actorParam = query.actorId !== undefined ? addParam(query.actorId) : null;
  const fromParam = query.from !== undefined ? addParam(query.from) : null;
  const toParam = query.to !== undefined ? addParam(query.to) : null;
  const cursorAtParam = query.cursor !== undefined ? addParam(query.cursor.occurredAt) : null;
  const cursorIdParam = query.cursor !== undefined ? addParam(query.cursor.id) : null;

  const ctes: string[] = [];
  const unionParts: string[] = [];

  activeBranches.forEach((branch, index) => {
    const ts = branch.columns.occurredAt;
    const predicates: string[] = [];
    if (branch.baseWhere) predicates.push(`(${branch.baseWhere})`);
    predicates.push(`${branch.columns.organizationId} = ${orgParam}`);

    if (branch.columns.competitionId !== null) {
      if (competitionParam !== null) {
        predicates.push(`(${branch.columns.competitionId}) = ${competitionParam}`);
      } else if (accessibleParam !== null) {
        predicates.push(
          `((${branch.columns.competitionId}) IS NULL OR (${branch.columns.competitionId}) = ANY(${accessibleParam}::text[]))`,
        );
      }
    }

    if (actorParam !== null && branch.columns.actorId !== null) {
      predicates.push(`(${branch.columns.actorId}) = ${actorParam}`);
    }

    if (query.action !== undefined) {
      if (branch.actionWhere) {
        const custom = branch.actionWhere(query.action, addParam);
        if (custom) predicates.push(`(${custom})`);
      } else if (!(branch.actions && branch.actions.length === 1)) {
        predicates.push(`(${branch.columns.action}) = ${addParam(query.action)}`);
      }
    }

    if (fromParam !== null) {
      predicates.push(`${ts} >= ${fromParam}::timestamptz`);
    }
    if (toParam !== null) {
      predicates.push(`${ts} < (${toParam}::timestamptz + interval '1 millisecond')`);
    }
    if (cursorAtParam !== null && cursorIdParam !== null) {
      predicates.push(`${ts} < (${cursorAtParam}::timestamptz + interval '1 millisecond')`);
      predicates.push(
        `(${ts} < ${cursorAtParam}::timestamptz OR (${branch.columns.id}) COLLATE "C" < ${cursorIdParam} COLLATE "C")`,
      );
    }

    const selectColumns = `
      ${branch.columns.id} AS id,
      ${branch.columns.organizationId} AS organization_id,
      ${branch.columns.competitionId ?? "NULL::text"} AS competition_id,
      ${branch.columns.actorId ?? "NULL::text"} AS actor_id,
      ${branch.columns.action} AS action,
      ${branch.columns.reason ?? "NULL::text"} AS reason,
      ${ts} AS raw_occurred_at,
      ${branch.columns.requestId ?? "NULL::text"} AS request_id,
      ${branch.columns.objectType} AS object_type,
      ${branch.columns.objectId} AS object_id,
      ${branch.columns.objectLabel ?? "NULL::text"} AS object_label,
      NULL::text AS object_href`;
    const whereClause = predicates.join(" AND ");

    ctes.push(
      `b${index}_head AS (
        SELECT ${selectColumns}
        FROM ${branch.from}
        WHERE ${whereClause}
        ORDER BY ${ts} DESC
        LIMIT ${limitParam}
      )`,
      `b${index}_boundary AS (
        SELECT date_trunc('milliseconds', MIN(raw_occurred_at)) AS ms
        FROM b${index}_head
        HAVING COUNT(*) = ${limitParam}
      )`,
      `b${index}_ties AS (
        SELECT ${selectColumns}
        FROM ${branch.from}
        WHERE EXISTS (SELECT 1 FROM b${index}_boundary)
          AND ${ts} >= (SELECT ms FROM b${index}_boundary)
          AND ${ts} < ((SELECT ms FROM b${index}_boundary) + interval '1 millisecond')
          AND ${whereClause}
      )`,
      `b${index} AS (
        SELECT * FROM (
          SELECT * FROM b${index}_head
          WHERE NOT EXISTS (SELECT 1 FROM b${index}_boundary)
             OR raw_occurred_at >= ((SELECT ms FROM b${index}_boundary) + interval '1 millisecond')
          UNION ALL
          SELECT * FROM b${index}_ties
        ) AS b${index}_combined
        ORDER BY date_trunc('milliseconds', raw_occurred_at) DESC, id COLLATE "C" DESC
        LIMIT ${limitParam}
      )`,
    );
    unionParts.push(`SELECT * FROM b${index}`);
  });

  const text =
    activeBranches.length === 1
      ? `WITH ${ctes.join(",\n")}
        SELECT id, organization_id, competition_id, actor_id, action, reason,
               date_trunc('milliseconds', raw_occurred_at) AS occurred_at,
               request_id, object_type, object_id, object_label, object_href
        FROM b0`
      : `WITH ${ctes.join(",\n")}
        SELECT id, organization_id, competition_id, actor_id, action, reason,
               date_trunc('milliseconds', raw_occurred_at) AS occurred_at,
               request_id, object_type, object_id, object_label, object_href
        FROM (${unionParts.join(" UNION ALL ")}) AS audit
        ORDER BY occurred_at DESC, id COLLATE "C" DESC
        LIMIT ${limitParam}`;

  return { text, values };
}

export class PostgresAuditSource implements OrganizationAuditSourcePort {
  constructor(
    private readonly pool: Pool,
    readonly branches: readonly AuditSqlBranch[],
  ) {}

  supportsAction(action: string): boolean {
    return this.branches.some((branch) => branchMatchesAction(branch, action));
  }

  supportsQuery(query: OrganizationAuditReadQuery): boolean {
    return this.branches.some((branch) => branchMatchesQuery(branch, query));
  }

  async read(query: OrganizationAuditReadQuery): Promise<readonly OrganizationAuditEntry[]> {
    const built = buildPostgresAuditQuery(this.branches, query);
    if (!built) return [];
    const rows = await getPgExecutor(this.pool).query(built.text, built.values);
    return rows.rows.map((raw) => {
      const row = rowSchema.parse(raw);
      const entry = {
        id: row.id,
        organizationId: asOrganizationId(row.organization_id),
        competitionId: row.competition_id ? asCompetitionId(row.competition_id) : null,
        actorId: row.actor_id ? asActorId(row.actor_id) : null,
        actorName: null,
        action: row.action,
        reason: row.reason,
        occurredAt: row.occurred_at,
        requestId: row.request_id,
        object: {
          type: row.object_type,
          id: row.object_id,
          label: row.object_label,
          href: row.object_href,
        },
      };
      return { ...entry, object: { ...entry.object, href: auditObjectHref(entry) } };
    });
  }
}
