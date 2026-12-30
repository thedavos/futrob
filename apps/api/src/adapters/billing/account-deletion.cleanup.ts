import { asOrganizationId, type ActorId, type OrganizationId } from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";

/** An order that is still being paid or will renew (ADR-0030). */
const OPEN_RENEWAL_SQL = `phase <> 'closed' AND NOT (phase = 'active' AND ending)`;

/** Keep management available until checkout is closed or renewal has been stopped. */
export async function hasPlayerRenewal(pool: Pool, actorId: ActorId) {
  const orders = await getPgExecutor(pool).query(
    `SELECT 1 FROM billing_orders WHERE actor_id = $1 AND ${OPEN_RENEWAL_SQL}`,
    [actorId],
  );
  return !!orders.rowCount;
}

/** Of the given organizations, those whose plan is still being paid or will renew. */
export async function listOrganizationsWithRenewal(
  pool: Pool,
  organizationIds: readonly OrganizationId[],
): Promise<ReadonlySet<OrganizationId>> {
  if (organizationIds.length === 0) return new Set();
  const orders = await getPgExecutor(pool).query<{ organization_id: string }>(
    `SELECT DISTINCT organization_id FROM billing_orders
     WHERE organization_id = ANY($1) AND ${OPEN_RENEWAL_SQL}`,
    [organizationIds],
  );
  return new Set(orders.rows.map((row) => asOrganizationId(row.organization_id)));
}

/** ADR-0030 keeps actor tombstones and historical audit entries, but no personal settings. */
export async function removeDeletedActorBilling(pool: Pool, actorId: ActorId) {
  const db = getPgExecutor(pool);
  await db.query("DELETE FROM billing_player_plus_preferences WHERE actor_id=$1", [actorId]);
  await db.query("DELETE FROM billing_subscriptions WHERE actor_id=$1", [actorId]);
}
