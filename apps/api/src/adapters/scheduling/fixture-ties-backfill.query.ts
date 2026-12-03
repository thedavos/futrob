import type { Pool } from "pg";
import {
  asCompetitionId,
  asOrganizationId,
  type CompetitionId,
  type OrganizationId,
} from "@futrob/shared-kernel";

export interface FixtureTieBackfillCompetition {
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
}

/**
 * Competitions with an active fixture whose later stages fill from results (#357). A tie approved
 * before tie decisions existed left a bare placeholder there, with no candidates to choose from.
 * Reconciling one that is already current changes nothing.
 */
export async function listFixtureTieBackfillCompetitions(
  pool: Pick<Pool, "query">,
): Promise<FixtureTieBackfillCompetition[]> {
  const result = await pool.query<{ organization_id: string; competition_id: string }>(
    `SELECT DISTINCT organization_id, competition_id
       FROM fixture_plans
      WHERE status = 'active'
        AND format IN ('knockout', 'groups-knockout', 'league-playoffs')
      ORDER BY organization_id, competition_id`,
  );
  return result.rows.map((row) => ({
    organizationId: asOrganizationId(row.organization_id),
    competitionId: asCompetitionId(row.competition_id),
  }));
}
