import type { FixtureEncounter, FixturePlan, FixturePlanRepository } from "@futrob/scheduling";
import type { CompetitionId, OrganizationId } from "@futrob/shared-kernel";
import type { PgExecutor } from "@/adapters/persistence/pg-transaction.ts";

export async function bumpFixturePlanRevision(
  executor: PgExecutor,
  input: {
    readonly organizationId: OrganizationId;
    readonly competitionId: CompetitionId;
    readonly fixturePlanId: string;
    readonly revision: number;
  },
): Promise<boolean> {
  const bumped = await executor.query(
    `UPDATE fixture_plans SET revision = revision + 1, updated_at = now()
     WHERE id = $1 AND organization_id = $2 AND competition_id = $3 AND revision = $4
     RETURNING revision`,
    [input.fixturePlanId, input.organizationId, input.competitionId, input.revision],
  );
  return bumped.rows.length > 0;
}

/** Advancement creates the series when both slots become Teams and drops it when reverted. */
export async function syncFixtureEncounterSeries(
  executor: PgExecutor,
  input: Parameters<FixturePlanRepository["updateEncounter"]>[0],
): Promise<void> {
  const { encounter } = input;
  if (!encounter.series) {
    await executor.query(
      `DELETE FROM encounter_series
       WHERE encounter_id = $1 AND fixture_plan_id = $2 AND organization_id = $3
         AND competition_id = $4`,
      [encounter.id, input.fixturePlanId, input.organizationId, input.competitionId],
    );
    return;
  }
  await executor.query(
    `INSERT INTO encounter_series (
       id, encounter_id, fixture_plan_id, organization_id, competition_id,
       resolution_mode, official_match_count
     ) VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (encounter_id) DO NOTHING`,
    [
      encounter.series.id,
      encounter.id,
      input.fixturePlanId,
      input.organizationId,
      input.competitionId,
      encounter.series.resolutionMode,
      encounter.series.officialMatches.length,
    ],
  );
}

export async function insertFixtureEncounter(
  executor: PgExecutor,
  plan: Pick<FixturePlan, "id" | "organizationId" | "competitionId">,
  encounter: FixtureEncounter,
): Promise<void> {
  await executor.query(
    `INSERT INTO fixture_encounters (
       id, fixture_plan_id, stage_id, round_id, organization_id, competition_id,
       encounter_order, group_id, home_slot, away_slot, scheduled_start_at, official_match_count,
       closed_without_result
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11, $12, $13)`,
    [
      encounter.id,
      plan.id,
      encounter.stageId,
      encounter.roundId,
      plan.organizationId,
      plan.competitionId,
      encounter.order,
      encounter.groupId ?? null,
      JSON.stringify(encounter.home),
      JSON.stringify(encounter.away),
      encounter.scheduledStartAt.toISOString(),
      encounter.officialMatchCount,
      encounter.closedWithoutResult === true,
    ],
  );
  if (!encounter.series) return;
  await executor.query(
    `INSERT INTO encounter_series (
       id, encounter_id, fixture_plan_id, organization_id, competition_id,
       resolution_mode, official_match_count
     ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      encounter.series.id,
      encounter.id,
      plan.id,
      plan.organizationId,
      plan.competitionId,
      encounter.series.resolutionMode,
      encounter.series.officialMatches.length,
    ],
  );
}
