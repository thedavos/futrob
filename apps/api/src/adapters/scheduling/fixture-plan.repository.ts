import type {
  ActiveEncounterPlacement,
  FixturePlan,
  FixturePlanRepository,
} from "@futrob/scheduling";
import {
  asTeamId,
  type CompetitionId,
  type EncounterId,
  type OrganizationId,
  type TeamId,
} from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { z } from "zod";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";
import type { PairedEncounterReader } from "@/application/scheduling/paired-encounters.ts";
import {
  idRowSchema,
  planRowSchema,
  rehydratePlan,
  pairedEncounterRowSchema,
} from "./fixture-plan-rows.ts";
import {
  bumpFixturePlanRevision,
  insertFixtureEncounters,
  syncFixtureEncounterSeries,
} from "./fixture-plan.writes.ts";

const activeTeamIdRowSchema = z.object({ team_id: z.string() });
const activeEncounterPlacementRowSchema = z.object({
  round_number: z.coerce.number().int(),
  total_rounds: z.coerce.number().int(),
  resolution_mode: z.enum(["independent_matches", "aggregate_score"]).nullable(),
});

export class PostgresFixturePlanRepository implements FixturePlanRepository, PairedEncounterReader {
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

  async listActivePairedEncounters(
    input: Parameters<PairedEncounterReader["listActivePairedEncounters"]>[0],
  ) {
    const { organizationId, competitionId, limit, after } = input;
    // The separate timestamp bound lets Postgres seek on fixture_encounters_schedule_index
    // before joining the rest of the key. COLLATE "C" keeps the ID tie-break locale-independent.
    const result = await getPgExecutor(this.pool).query(
      `SELECT e.id, e.scheduled_start_at, e.official_match_count,
              e.home_slot->>'teamId' AS home_team_id, e.away_slot->>'teamId' AS away_team_id,
              e.round_id, r.round_number, counts.total_rounds, e.stage_id, s.kind AS stage_kind, s.stage_order,
              (SELECT resolution_mode FROM encounter_series WHERE encounter_id = e.id) AS resolution_mode
       FROM fixture_encounters e
       JOIN fixture_plans p ON p.id = e.fixture_plan_id
         AND p.organization_id = e.organization_id AND p.competition_id = e.competition_id
       JOIN fixture_stages s ON s.id = e.stage_id
       JOIN fixture_rounds r ON r.id = e.round_id
       CROSS JOIN LATERAL (
         SELECT count(*)::int AS total_rounds FROM fixture_rounds WHERE stage_id = e.stage_id
       ) counts
       WHERE e.organization_id = $1 AND e.competition_id = $2 AND p.status = 'active'
         AND e.home_slot @> '{"kind":"team"}' AND e.away_slot @> '{"kind":"team"}'
         AND NOT e.closed_without_result
         AND e.scheduled_start_at >= $4
         AND (e.scheduled_start_at, s.stage_order, r.round_number, e.id COLLATE "C")
           > ($4::timestamptz, $5::bigint, $6::bigint, $7::text)
       ORDER BY e.scheduled_start_at, s.stage_order, r.round_number, e.id COLLATE "C"
       LIMIT $3`,
      [
        organizationId,
        competitionId,
        limit,
        after?.scheduledStartAt.toISOString() ?? "-infinity",
        after?.stageOrder ?? 0,
        after?.roundNumber ?? 0,
        after?.encounterId ?? "",
      ],
    );
    return result.rows.map((row) => pairedEncounterRowSchema.parse(row));
  }

  async listActiveTeamIds(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
  ): Promise<readonly TeamId[]> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT DISTINCT slot->>'teamId' AS team_id
       FROM fixture_plans AS plan
       INNER JOIN fixture_encounters AS encounter
         ON encounter.fixture_plan_id = plan.id
        AND encounter.organization_id = plan.organization_id
        AND encounter.competition_id = plan.competition_id
       CROSS JOIN LATERAL (VALUES (encounter.home_slot), (encounter.away_slot)) AS slots(slot)
       WHERE plan.organization_id = $1
         AND plan.competition_id = $2
         AND plan.status = 'active'
         AND slot->>'kind' = 'team'
         AND slot->>'teamId' IS NOT NULL`,
      [organizationId, competitionId],
    );
    return result.rows.map((row) => asTeamId(activeTeamIdRowSchema.parse(row).team_id));
  }

  async findActiveEncounterPlacement(input: {
    readonly organizationId: OrganizationId;
    readonly competitionId: CompetitionId;
    readonly encounterId: EncounterId;
  }): Promise<ActiveEncounterPlacement | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT
         round.round_number,
         (SELECT COUNT(*)::int FROM fixture_rounds AS r WHERE r.fixture_plan_id = plan.id) AS total_rounds,
         series.resolution_mode
       FROM fixture_encounters AS encounter
       INNER JOIN fixture_plans AS plan
         ON plan.id = encounter.fixture_plan_id
        AND plan.organization_id = encounter.organization_id
        AND plan.competition_id = encounter.competition_id
       INNER JOIN fixture_rounds AS round
         ON round.id = encounter.round_id
        AND round.fixture_plan_id = plan.id
       LEFT JOIN encounter_series AS series
         ON series.encounter_id = encounter.id
       WHERE encounter.id = $1
         AND encounter.organization_id = $2
         AND encounter.competition_id = $3
         AND plan.status = 'active'
       ORDER BY plan.generation_version ASC
       LIMIT 1`,
      [input.encounterId, input.organizationId, input.competitionId],
    );
    const row = result.rows[0];
    if (!row) return null;
    const parsed = activeEncounterPlacementRowSchema.parse(row);
    return {
      roundNumber: parsed.round_number,
      totalRounds: parsed.total_rounds > 0 ? parsed.total_rounds : null,
      resolutionMode: parsed.resolution_mode,
    };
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
    await insertFixtureEncounters(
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
    await syncFixtureEncounterSeries(executor, input);
    return this.findById(input.organizationId, input.competitionId, input.fixturePlanId);
  }

  async replaceRoundEncounters(
    input: Parameters<FixturePlanRepository["replaceRoundEncounters"]>[0],
  ): Promise<FixturePlan | null> {
    const executor = getPgExecutor(this.pool);
    if (!(await bumpFixturePlanRevision(executor, input))) return null;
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
    await insertFixtureEncounters(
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
    if (!(await bumpFixturePlanRevision(executor, input))) return null;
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
