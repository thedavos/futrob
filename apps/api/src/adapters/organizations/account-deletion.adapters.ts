import type { AccountDeletionBlocker } from "@futrob/identity";
import { asOrganizationId, type ActorId, type OrganizationId } from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { ACTIVE_COMPETITION_STATUSES_SQL } from "@/adapters/persistence/active-competition-statuses.sql.ts";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";

/** Billing's answer to which of these organizations still pay a plan. */
export type OrganizationRenewalsReader = (
  organizationIds: readonly OrganizationId[],
) => Promise<ReadonlySet<OrganizationId>>;

/**
 * Organizations the actor organizes alone while they run active competitions or pay for a plan:
 * without an organizer nobody could cancel its renewal.
 */
export async function listSoleOrganizerBlockers(
  pool: Pool,
  actorId: ActorId,
  organizationsWithRenewal: OrganizationRenewalsReader,
): Promise<AccountDeletionBlocker[]> {
  const result = await getPgExecutor(pool).query<{
    id: string;
    name: string;
    has_active_competition: boolean;
  }>(
    `SELECT organization.id, organization.name,
       EXISTS (
         SELECT 1 FROM competitions competition
         WHERE competition.organization_id = membership.organization_id
           AND competition.status IN ${ACTIVE_COMPETITION_STATUSES_SQL}
       ) AS has_active_competition
     FROM organization_memberships membership
     JOIN organizations organization ON organization.id = membership.organization_id
     WHERE membership.actor_id = $1 AND membership.role = 'organizer'
       AND NOT EXISTS (
         SELECT 1 FROM organization_memberships other
         WHERE other.organization_id = membership.organization_id
           AND other.role = 'organizer' AND other.actor_id <> membership.actor_id
       )
     ORDER BY organization.name, organization.id`,
    [actorId],
  );
  const organizations = result.rows.map((row) => ({
    id: asOrganizationId(row.id),
    name: row.name,
    hasActiveCompetition: row.has_active_competition,
  }));
  const renewing = await organizationsWithRenewal(organizations.map(({ id }) => id));
  return organizations
    .filter(({ id, hasActiveCompetition }) => hasActiveCompetition || renewing.has(id))
    .map(({ id, name }) => ({
      kind: "sole-organizer",
      organizationId: id,
      organizationName: name,
    }));
}

/**
 * Reaction to `identity.actor-deleted`: the actor leaves every organization and loses the
 * permissions granted to them. Grants they gave others and audit rows stay.
 */
export async function removeDeletedActorFromOrganizations(
  pool: Pool,
  actorId: ActorId,
): Promise<void> {
  const db = getPgExecutor(pool);
  await db.query(`DELETE FROM organization_memberships WHERE actor_id = $1`, [actorId]);
  await db.query(`DELETE FROM authorization_grants WHERE actor_id = $1`, [actorId]);
  await db.query(`DELETE FROM platform_role_assignments WHERE actor_id = $1`, [actorId]);
}
