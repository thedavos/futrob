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

/** Encounters and their series, one statement per table (#403). */
export async function insertFixtureEncounters(
  executor: PgExecutor,
  plan: Pick<FixturePlan, "id" | "organizationId" | "competitionId">,
  encounters: readonly FixtureEncounter[],
): Promise<void> {
  if (encounters.length === 0) return;
  await executor.query(
    `INSERT INTO fixture_encounters (
       id, fixture_plan_id, stage_id, round_id, organization_id, competition_id,
       encounter_order, group_id, home_slot, away_slot, scheduled_start_at, official_match_count,
       closed_without_result
     )
     SELECT id, $2, stage_id, round_id, $3, $4, encounter_order, group_id, home_slot::jsonb,
            away_slot::jsonb, scheduled_start_at, official_match_count, closed_without_result
     FROM UNNEST(
       $1::text[], $5::text[], $6::text[], $7::int[], $8::text[], $9::text[], $10::text[],
       $11::timestamptz[], $12::int[], $13::boolean[]
     ) AS input(
       id, stage_id, round_id, encounter_order, group_id, home_slot, away_slot,
       scheduled_start_at, official_match_count, closed_without_result
     )`,
    [
      encounters.map((encounter) => encounter.id),
      plan.id,
      plan.organizationId,
      plan.competitionId,
      encounters.map((encounter) => encounter.stageId),
      encounters.map((encounter) => encounter.roundId),
      encounters.map((encounter) => encounter.order),
      encounters.map((encounter) => encounter.groupId ?? null),
      encounters.map((encounter) => JSON.stringify(encounter.home)),
      encounters.map((encounter) => JSON.stringify(encounter.away)),
      encounters.map((encounter) => encounter.scheduledStartAt.toISOString()),
      encounters.map((encounter) => encounter.officialMatchCount),
      encounters.map((encounter) => encounter.closedWithoutResult === true),
    ],
  );
  const series = encounters.flatMap((encounter) =>
    encounter.series ? [{ encounterId: encounter.id, series: encounter.series }] : [],
  );
  if (series.length === 0) return;
  await executor.query(
    `INSERT INTO encounter_series (
       id, encounter_id, fixture_plan_id, organization_id, competition_id,
       resolution_mode, official_match_count
     )
     SELECT id, encounter_id, $3, $4, $5, resolution_mode, official_match_count
     FROM UNNEST($1::text[], $2::text[], $6::text[], $7::int[])
       AS input(id, encounter_id, resolution_mode, official_match_count)`,
    [
      series.map(({ series: item }) => item.id),
      series.map(({ encounterId }) => encounterId),
      plan.id,
      plan.organizationId,
      plan.competitionId,
      series.map(({ series: item }) => item.resolutionMode),
      series.map(({ series: item }) => item.officialMatches.length),
    ],
  );
}
