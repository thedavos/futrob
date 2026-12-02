import type { Pool } from "pg";
import {
  asCompetitionId,
  asOrganizationId,
  type CompetitionId,
  type OrganizationId,
} from "@futrob/shared-kernel";
import { LEGACY_COMPETITION_STANDING_FORMULA_VERSION } from "@futrob/statistics";

export interface StandingsBackfillCompetition {
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
  /** Why it is listed: a table stored before #359, an active deduction, or both. */
  readonly reasons: readonly string[];
}

/**
 * Competitions whose tables or bracket may predate #359: a `points-gd-gf-v1` table, or an active
 * points deduction, whose bracket may have been filled before deductions counted even when the
 * table was already rebuilt to v2. Refreshing one that is already right changes nothing.
 */
export async function listStandingsBackfillCompetitions(
  pool: Pick<Pool, "query">,
): Promise<StandingsBackfillCompetition[]> {
  const result = await pool.query<{
    organization_id: string;
    competition_id: string;
    legacy_table: boolean;
    active_deduction: boolean;
  }>(
    `SELECT organization_id, competition_id,
            bool_or(legacy_table) AS legacy_table,
            bool_or(active_deduction) AS active_deduction
       FROM (
         SELECT organization_id, competition_id, true AS legacy_table, false AS active_deduction
           FROM competition_standing_snapshots
          WHERE formula_version = $1
         UNION ALL
         SELECT organization_id, competition_id, false, true
           FROM competition_sanctions
          WHERE type = 'points_deduction' AND revoked_at IS NULL
       ) AS pending
      GROUP BY organization_id, competition_id
      ORDER BY organization_id, competition_id`,
    [LEGACY_COMPETITION_STANDING_FORMULA_VERSION],
  );
  return result.rows.map((row) => ({
    organizationId: asOrganizationId(row.organization_id),
    competitionId: asCompetitionId(row.competition_id),
    reasons: [
      ...(row.legacy_table ? [`${LEGACY_COMPETITION_STANDING_FORMULA_VERSION} table`] : []),
      ...(row.active_deduction ? ["active points deduction"] : []),
    ],
  }));
}
