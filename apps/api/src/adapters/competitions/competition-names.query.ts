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
