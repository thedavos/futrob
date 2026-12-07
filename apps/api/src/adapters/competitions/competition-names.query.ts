import { asCompetitionId, type CompetitionId, type OrganizationId } from "@futrob/shared-kernel";
import { pgTextSchema } from "@/adapters/persistence/pg-scalar.ts";
import type { PgExecutor } from "@/adapters/persistence/pg-transaction.ts";

/** One page of an organization's competitions by id; `after` is the last id of the previous page. */
export async function listCompetitionNames(
  executor: PgExecutor,
  input: {
    readonly organizationId: OrganizationId;
    readonly limit: number;
    readonly after?: CompetitionId;
  },
): Promise<readonly { readonly id: CompetitionId; readonly name: string }[]> {
  const result = await executor.query(
    `SELECT id, name
     FROM competitions
     WHERE organization_id = $1
       AND ($3::text IS NULL OR id > $3)
     ORDER BY id ASC
     LIMIT $2`,
    [input.organizationId, input.limit, input.after ?? null],
  );
  return result.rows.map((row) => ({
    id: asCompetitionId(pgTextSchema.parse(row.id)),
    name: pgTextSchema.parse(row.name),
  }));
}

/** Resolves competition names in a single query scoped by `(organization_id, id)`. */
export async function findCompetitionNamesByIds(
  executor: PgExecutor,
  refs: readonly {
    readonly organizationId: OrganizationId;
    readonly competitionId: CompetitionId;
  }[],
): Promise<ReadonlyMap<CompetitionId, string>> {
  if (refs.length === 0) return new Map();

  const seen = new Set<string>();
  const organizationIds: OrganizationId[] = [];
  const competitionIds: CompetitionId[] = [];
  for (const ref of refs) {
    const key = `${ref.organizationId}\0${ref.competitionId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    organizationIds.push(ref.organizationId);
    competitionIds.push(ref.competitionId);
  }

  const result = await executor.query(
    `SELECT c.id, c.name
     FROM competitions c
     INNER JOIN UNNEST($1::text[], $2::text[]) AS req(organization_id, competition_id)
       ON c.organization_id = req.organization_id
      AND c.id = req.competition_id`,
    [organizationIds, competitionIds],
  );

  const names = new Map<CompetitionId, string>();
  for (const row of result.rows) {
    names.set(asCompetitionId(pgTextSchema.parse(row.id)), pgTextSchema.parse(row.name));
  }
  return names;
}
