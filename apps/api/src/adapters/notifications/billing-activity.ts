import type { Pool } from "pg";
import { z } from "zod";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";

// Count a published fact once even if the feed delivered it to several audiences.
export async function billingActivity(
  pool: Pool,
  org: string,
  buyer: string,
  start: Date,
  end: Date,
) {
  const result = await getPgExecutor(pool).query(
    `SELECT kind, count(*)::int AS total,
 count(*) FILTER (WHERE actor_id=$2)::int AS buyer, min(opened_at) AS first,max(opened_at) AS last FROM
 (SELECT DISTINCT ON(source_name,source_id) kind,actor_id,opened_at FROM activity_entries
 WHERE organization_id=$1 AND opened_at>=$3 AND opened_at<$4 AND opened_at<=now()
 ORDER BY source_name,source_id,opened_at) facts GROUP BY kind ORDER BY kind`,
    [org, buyer, start, end],
  );
  return z
    .array(
      z.object({
        kind: z.string(),
        total: z.number(),
        buyer: z.number(),
        first: z.date(),
        last: z.date(),
      }),
    )
    .parse(result.rows);
}
