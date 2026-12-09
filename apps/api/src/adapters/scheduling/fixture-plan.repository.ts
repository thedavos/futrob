import type { FixtureEncounter, FixturePlan, FixturePlanRepository } from "@futrob/scheduling";
import { type CompetitionId, type OrganizationId } from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";
import { idRowSchema, planRowSchema, rehydratePlan } from "./fixture-plan-rows.ts";

export class PostgresFixturePlanRepository implements FixturePlanRepository {
  constructor(private readonly pool: Pool) {}

  async findByGenerationVersion(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
    generationVersion: number,
  ): Promise<FixturePlan | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT id FROM fixture_plans
       WHERE organization_id = $1 AND competition_id = $2 AND generation_version = $3`,
      [organizationId, competitionId, generationVersion],
    );
    const id = result.rows[0] ? idRowSchema.parse(result.rows[0]).id : undefined;
    return id ? this.findById(organizationId, competitionId, id) : null;
  }

  async findById(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
    fixturePlanId: string,
  ): Promise<FixturePlan | null> {
    const executor = getPgExecutor(this.pool);
    const planResult = await executor.query(
      `SELECT id, revision, status, generation_key, generation_fingerprint, organization_id,
              competition_id, rules_version, generation_version, format, time_zone,
              home_and_away, seed, withdrawn_team_ids
       FROM fixture_plans
       WHERE id = $1 AND organization_id = $2 AND competition_id = $3`,
      [fixturePlanId, organizationId, competitionId],
    );
    const planRow = planResult.rows[0] ? planRowSchema.parse(planResult.rows[0]) : undefined;
    if (!planRow) return null;
    const [stageResult, roundResult, encounterResult] = await Promise.all([
      executor.query(
        `SELECT id, kind, stage_order FROM fixture_stages
         WHERE fixture_plan_id = $1 ORDER BY stage_order`,
        [fixturePlanId],
      ),
      executor.query(
        `SELECT id, stage_id, round_number, scheduled_start_at FROM fixture_rounds
         WHERE fixture_plan_id = $1 ORDER BY stage_id, round_number`,
        [fixturePlanId],
      ),
      executor.query(
        `SELECT encounter.id, encounter.stage_id, encounter.round_id,
                encounter.encounter_order, encounter.group_id, encounter.home_slot,
                encounter.away_slot, encounter.scheduled_start_at,
                encounter.official_match_count, encounter.closed_without_result,
                series.id AS series_id, series.resolution_mode
         FROM fixture_encounters encounter
         LEFT JOIN encounter_series series ON series.encounter_id = encounter.id
         WHERE encounter.fixture_plan_id = $1
         ORDER BY encounter.round_id, encounter.encounter_order`,
        [fixturePlanId],
      ),
    ]);
    return rehydratePlan(planRow, stageResult.rows, roundResult.rows, encounterResult.rows);
  }

  async listActive(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
  ): Promise<FixturePlan[]> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT id FROM fixture_plans
       WHERE organization_id = $1 AND competition_id = $2 AND status = 'active'
       ORDER BY generation_version`,
      [organizationId, competitionId],
    );
    const plans = await Promise.all(
      result.rows.map((row) =>
        this.findById(organizationId, competitionId, idRowSchema.parse(row).id),
      ),
    );
    return plans.filter((plan): plan is FixturePlan => plan !== null);
  }

  async containsEncounter(
    input: Parameters<FixturePlanRepository["containsEncounter"]>[0],
  ): Promise<boolean> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT 1 FROM fixture_encounters
       WHERE id = $1 AND organization_id = $2 AND competition_id = $3`,
      [input.encounterId, input.organizationId, input.competitionId],
    );
    return Boolean(result.rows[0]);
  }

  async save(
    plan: FixturePlan,
  ): Promise<{ readonly plan: FixturePlan; readonly created: boolean }> {
    const executor = getPgExecutor(this.pool);
    const inserted = await executor.query(
      `INSERT INTO fixture_plans (
         id, revision, status, generation_key, generation_fingerprint, organization_id,
         competition_id, rules_version, generation_version, format, time_zone, home_and_away, seed
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb)
       ON CONFLICT (organization_id, competition_id, generation_version) DO NOTHING
       RETURNING id`,
      [
        plan.id,
        plan.revision,
        plan.status,
        plan.generationKey,
        plan.generationFingerprint,
        plan.organizationId,
        plan.competitionId,
        plan.rulesVersion,
        plan.generationVersion,
        plan.format,
        plan.timeZone,
        plan.homeAndAway,
        JSON.stringify(plan.seed),
      ],
    );
    if (!inserted.rows[0]) {
      const existing = await this.findByGenerationVersion(
        plan.organizationId,
        plan.competitionId,
        plan.generationVersion,
      );
      if (!existing)
        throw new Error("Fixture generation version conflict without a persisted plan");
      return { plan: existing, created: false };
    }
    // One statement per table, whatever the size of the plan (#403).
    if (plan.stages.length > 0) {
      await executor.query(
        `INSERT INTO fixture_stages (id, fixture_plan_id, organization_id, competition_id, kind, stage_order)
         SELECT id, $2, $3, $4, kind, stage_order
         FROM UNNEST($1::text[], $5::text[], $6::int[]) AS input(id, kind, stage_order)`,
        [
          plan.stages.map((stage) => stage.id),
          plan.id,
          plan.organizationId,
          plan.competitionId,
          plan.stages.map((stage) => stage.kind),
          plan.stages.map((stage) => stage.order),
        ],
      );
    }
    const rounds = plan.stages.flatMap((stage) =>
      stage.rounds.map((round) => ({ stageId: stage.id, round })),
    );
    if (rounds.length > 0) {
      await executor.query(
        `INSERT INTO fixture_rounds (
           id, fixture_plan_id, stage_id, organization_id, competition_id, round_number,
           scheduled_start_at
         )
         SELECT id, $2, stage_id, $3, $4, round_number, scheduled_start_at
         FROM UNNEST($1::text[], $5::text[], $6::int[], $7::timestamptz[])
           AS input(id, stage_id, round_number, scheduled_start_at)`,
        [
          rounds.map(({ round }) => round.id),
          plan.id,
          plan.organizationId,
          plan.competitionId,
          rounds.map(({ stageId }) => stageId),
          rounds.map(({ round }) => round.number),
          rounds.map(({ round }) => round.scheduledStartAt.toISOString()),
        ],
      );
    }
    await insertEncounters(
      executor,
      plan,
      rounds.flatMap(({ round }) => round.encounters),
    );
    return { plan, created: true };
  }

  async updateEncounter(
    input: Parameters<FixturePlanRepository["updateEncounter"]>[0],
  ): Promise<FixturePlan | null> {
    const executor = getPgExecutor(this.pool);
    const bumped = await executor.query(
      `UPDATE fixture_plans SET revision = revision + 1, updated_at = now()
       WHERE id = $1 AND organization_id = $2 AND competition_id = $3 AND revision = $4
       RETURNING revision`,
      [input.fixturePlanId, input.organizationId, input.competitionId, input.revision],
    );
    if (!bumped.rows[0]) return null;
    await executor.query(
      `UPDATE fixture_encounters SET home_slot = $1::jsonb, away_slot = $2::jsonb,
              scheduled_start_at = $3, closed_without_result = $8
       WHERE id = $4 AND fixture_plan_id = $5 AND organization_id = $6 AND competition_id = $7`,
      [
        JSON.stringify(input.encounter.home),
        JSON.stringify(input.encounter.away),
        input.encounter.scheduledStartAt.toISOString(),
        input.encounter.id,
        input.fixturePlanId,
        input.organizationId,
        input.competitionId,
        input.encounter.closedWithoutResult === true,
      ],
    );
    await syncEncounterSeries(executor, input);
    return this.findById(input.organizationId, input.competitionId, input.fixturePlanId);
  }

  async replaceRoundEncounters(
    input: Parameters<FixturePlanRepository["replaceRoundEncounters"]>[0],
  ): Promise<FixturePlan | null> {
    const executor = getPgExecutor(this.pool);
    if (!(await bumpRevision(executor, input))) return null;
    const kept = input.encounters.map((encounter) => encounter.id);
    await executor.query(
      `DELETE FROM fixture_encounters
       WHERE round_id = $1 AND fixture_plan_id = $2 AND organization_id = $3
         AND competition_id = $4 AND NOT (id = ANY($5::text[]))`,
      [input.roundId, input.fixturePlanId, input.organizationId, input.competitionId, kept],
    );
    const present = await executor.query(
      `SELECT id FROM fixture_encounters
       WHERE round_id = $1 AND fixture_plan_id = $2 AND organization_id = $3
         AND competition_id = $4`,
      [input.roundId, input.fixturePlanId, input.organizationId, input.competitionId],
    );
    const existing = new Set(present.rows.map((row) => idRowSchema.parse(row).id));
    const scope = {
      id: input.fixturePlanId,
      organizationId: input.organizationId,
      competitionId: input.competitionId,
    };
    await insertEncounters(
      executor,
      scope,
      input.encounters.filter((encounter) => !existing.has(encounter.id)),
    );
    return this.findById(input.organizationId, input.competitionId, input.fixturePlanId);
  }

  async removeRounds(
    input: Parameters<FixturePlanRepository["removeRounds"]>[0],
  ): Promise<FixturePlan | null> {
    const executor = getPgExecutor(this.pool);
    if (!(await bumpRevision(executor, input))) return null;
    await executor.query(
      `DELETE FROM fixture_rounds
       WHERE fixture_plan_id = $1 AND organization_id = $2 AND competition_id = $3
         AND id = ANY($4::text[])`,
      [input.fixturePlanId, input.organizationId, input.competitionId, [...input.roundIds]],
    );
    return this.findById(input.organizationId, input.competitionId, input.fixturePlanId);
  }

  async setWithdrawnTeams(
    input: Parameters<FixturePlanRepository["setWithdrawnTeams"]>[0],
  ): Promise<FixturePlan | null> {
    const updated = await getPgExecutor(this.pool).query(
      `UPDATE fixture_plans
       SET withdrawn_team_ids = $5::jsonb, revision = revision + 1, updated_at = now()
       WHERE id = $1 AND organization_id = $2 AND competition_id = $3 AND revision = $4
       RETURNING id`,
      [
        input.fixturePlanId,
        input.organizationId,
        input.competitionId,
        input.revision,
        JSON.stringify(input.teamIds),
      ],
    );
    if (!updated.rows[0]) return null;
    return this.findById(input.organizationId, input.competitionId, input.fixturePlanId);
  }

  async markSuperseded(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
    exceptPlanId: string,
  ): Promise<void> {
    await getPgExecutor(this.pool).query(
      `UPDATE fixture_plans SET status = 'superseded', updated_at = now()
       WHERE organization_id = $1 AND competition_id = $2 AND id <> $3 AND status = 'active'`,
      [organizationId, competitionId, exceptPlanId],
    );
  }
}

type Executor = ReturnType<typeof getPgExecutor>;

async function bumpRevision(
  executor: Executor,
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
async function syncEncounterSeries(
  executor: Executor,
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
async function insertEncounters(
  executor: Executor,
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
