import { asActorId, type ActorId } from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";

/**
 * The configured system actor when identity provisioned it. In-memory stores keep no actors
 * and no foreign keys, so there the configured id is enough.
 */
export async function findProvisionedSystemActor(
  pool: Pool | undefined,
  configuredId: string | undefined,
): Promise<ActorId | null> {
  if (!configuredId) return null;
  if (!pool) return asActorId(configuredId);
  const result = await getPgExecutor(pool).query("SELECT id FROM actors WHERE id = $1", [
    configuredId,
  ]);
  return result.rows.length === 1 ? asActorId(configuredId) : null;
}
