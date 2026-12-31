import type { EncounterSummaryReaderPort } from "@futrob/results";
import {
  asFixtureStageId,
  type OfficialMatch,
  type EncounterWindowReaderPort,
  type EncounterScheduleRepository,
  type EncounterScheduleSnapshot,
  type UpcomingEncounter,
} from "@futrob/scheduling";
import {
  asCompetitionId,
  asEncounterId,
  asOrganizationId,
  asTeamId,
  compareByTime,
  type EncounterId,
  type TeamId,
} from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { z } from "zod";
import { pgTextSchema, pgTimestampSchema } from "@/adapters/persistence/pg-scalar.ts";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";

const encounterScheduleRowSchema = z.object({
  encounter_id: pgTextSchema,
  organization_id: pgTextSchema,
  competition_id: pgTextSchema,
  stage_id: pgTextSchema.nullable(),
  home_team_id: pgTextSchema,
  away_team_id: pgTextSchema,
  scheduled_start_at: pgTimestampSchema,
  official_match_count: z.coerce.number().pipe(z.union([z.literal(1), z.literal(2)])),
});

const upcomingEncounterRowSchema = encounterScheduleRowSchema.extend({
  starts_at: pgTimestampSchema,
});

export class InMemoryEncounterScheduleRepository
  implements EncounterScheduleRepository, EncounterWindowReaderPort, EncounterSummaryReaderPort
{
  readonly rows = new Map<EncounterId, EncounterScheduleSnapshot>();

  /** `officialMatches` gives each slot's own start to the window search (#360). */
  constructor(
    private readonly officialMatches?: { readonly rows: ReadonlyMap<string, OfficialMatch> },
  ) {}

  async findById(encounterId: EncounterId): Promise<EncounterScheduleSnapshot | null> {
    return this.rows.get(encounterId) ?? null;
  }

  async findByIds(encounterIds: readonly EncounterId[]): Promise<EncounterScheduleSnapshot[]> {
    return encounterIds.flatMap((encounterId) => {
      const row = this.rows.get(encounterId);
      return row ? [row] : [];
    });
  }

  async findInCompetition(
    input: Parameters<EncounterSummaryReaderPort["findInCompetition"]>[0],
  ): Promise<EncounterScheduleSnapshot[]> {
    return (await this.findByIds(input.encounterIds)).filter(
      (row) =>
        row.organizationId === input.organizationId && row.competitionId === input.competitionId,
    );
  }

  async upsert(snapshot: EncounterScheduleSnapshot): Promise<EncounterScheduleSnapshot | null> {
    const existing = this.rows.get(snapshot.encounterId);
    if (
      existing &&
      (existing.organizationId !== snapshot.organizationId ||
        existing.competitionId !== snapshot.competitionId)
    ) {
      return null;
    }
    this.rows.set(snapshot.encounterId, snapshot);
    return snapshot;
  }

  async upsertMany(snapshots: readonly EncounterScheduleSnapshot[]): Promise<void> {
    for (const snapshot of snapshots) await this.upsert(snapshot);
  }

  async deleteByEncounterIds(encounterIds: readonly EncounterId[]): Promise<void> {
    for (const encounterId of encounterIds) this.rows.delete(encounterId);
  }

  async findNextUpcomingByTeamIds(
    teamIds: readonly TeamId[],
    now: Date,
  ): Promise<UpcomingEncounter | null> {
    if (teamIds.length === 0) return null;
    const wanted = new Set(teamIds);
    return (
      [...this.rows.values()]
        .filter((row) => wanted.has(row.homeTeamId) || wanted.has(row.awayTeamId))
        .flatMap((encounter) =>
          this.slotStarts(encounter)
            .filter((startsAt) => startsAt >= now)
            .map((startsAt): UpcomingEncounter => ({ encounter, startsAt })),
        )
        .sort((left, right) => {
          const byTime = left.startsAt.getTime() - right.startsAt.getTime();
          return byTime !== 0
            ? byTime
            : left.encounter.encounterId.localeCompare(right.encounter.encounterId);
        })[0] ?? null
    );
  }

  async listStartingBetween(
    input: Parameters<EncounterWindowReaderPort["listStartingBetween"]>[0],
  ): Promise<readonly EncounterScheduleSnapshot[]> {
    const order = (
      left: Pick<EncounterScheduleSnapshot, "scheduledStartAt" | "encounterId">,
      right: Pick<EncounterScheduleSnapshot, "scheduledStartAt" | "encounterId">,
    ) => {
      const byTime = compareByTime<typeof left>((row) => row.scheduledStartAt)(left, right);
      return byTime !== 0 ? byTime : left.encounterId.localeCompare(right.encounterId);
    };
    const after = input.after;
    return [...this.rows.values()]
      .filter((row) =>
        this.slotStarts(row).some((start) => start >= input.from && start <= input.to),
      )
      .filter((row) => after === undefined || order(row, after) > 0)
      .sort(order)
      .slice(0, input.limit);
  }

  async listByOrganizationTeamsAndWindow(
    input: Parameters<EncounterWindowReaderPort["listByOrganizationTeamsAndWindow"]>[0],
  ): Promise<readonly EncounterScheduleSnapshot[]> {
    if (input.teamIds.length === 0) return [];
    const wanted = new Set(input.teamIds);
    return [...this.rows.values()]
      .filter(
        (row) =>
          row.organizationId === input.organizationId &&
          (wanted.has(row.homeTeamId) || wanted.has(row.awayTeamId)) &&
          this.slotStarts(row).some((start) => start >= input.from && start <= input.to),
      )
      .sort((left, right) => {
        const byTime = compareByTime<EncounterScheduleSnapshot>((row) => row.scheduledStartAt)(
          left,
          right,
        );
        return byTime !== 0 ? byTime : left.encounterId.localeCompare(right.encounterId);
      });
  }

  /** The Encounter start and the start of each OfficialMatch it plays, not of a slot it dropped. */
  private slotStarts(row: EncounterScheduleSnapshot): readonly Date[] {
    const starts = [row.scheduledStartAt];
    for (const match of this.officialMatches?.rows.values() ?? []) {
      if (
        match.encounterId === row.encounterId &&
        match.organizationId === row.organizationId &&
        match.slot <= row.officialMatchCount
      ) {
        starts.push(match.scheduledStartAt);
      }
    }
    return starts;
  }
}

/** An Encounter ID already taken by another tenant/competition is never reparented. */
const ON_ENCOUNTER_CONFLICT = `ON CONFLICT (encounter_id) DO UPDATE SET
         stage_id = EXCLUDED.stage_id,
         home_team_id = EXCLUDED.home_team_id,
         away_team_id = EXCLUDED.away_team_id,
         scheduled_start_at = EXCLUDED.scheduled_start_at,
         official_match_count = EXCLUDED.official_match_count
       WHERE encounter_schedule_snapshots.organization_id = EXCLUDED.organization_id
         AND encounter_schedule_snapshots.competition_id = EXCLUDED.competition_id`;

export class PostgresEncounterScheduleRepository
  implements EncounterScheduleRepository, EncounterWindowReaderPort, EncounterSummaryReaderPort
{
  constructor(private readonly pool: Pool) {}

  async findById(encounterId: EncounterId): Promise<EncounterScheduleSnapshot | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT encounter_id, organization_id, competition_id, stage_id, home_team_id, away_team_id,
              scheduled_start_at, official_match_count
       FROM encounter_schedule_snapshots
       WHERE encounter_id = $1`,
      [encounterId],
    );
    const row = result.rows[0];
    return row ? rehydrateEncounterScheduleSnapshot(encounterScheduleRowSchema.parse(row)) : null;
  }

  async findByIds(encounterIds: readonly EncounterId[]): Promise<EncounterScheduleSnapshot[]> {
    if (encounterIds.length === 0) return [];
    const result = await getPgExecutor(this.pool).query(
      `SELECT encounter_id, organization_id, competition_id, stage_id, home_team_id, away_team_id,
              scheduled_start_at, official_match_count
       FROM encounter_schedule_snapshots
       WHERE encounter_id = ANY($1::text[])`,
      [encounterIds],
    );
    return result.rows
      .map((row) => rehydrateEncounterScheduleSnapshot(encounterScheduleRowSchema.parse(row)))
      .filter((row): row is EncounterScheduleSnapshot => row !== null);
  }

  async findInCompetition(
    input: Parameters<EncounterSummaryReaderPort["findInCompetition"]>[0],
  ): Promise<EncounterScheduleSnapshot[]> {
    if (input.encounterIds.length === 0) return [];
    const result = await getPgExecutor(this.pool).query(
      `SELECT encounter_id, organization_id, competition_id, stage_id, home_team_id, away_team_id,
              scheduled_start_at, official_match_count
       FROM encounter_schedule_snapshots
       WHERE encounter_id = ANY($1::text[])
         AND organization_id = $2
         AND competition_id = $3`,
      [input.encounterIds, input.organizationId, input.competitionId],
    );
    return result.rows
      .map((row) => rehydrateEncounterScheduleSnapshot(encounterScheduleRowSchema.parse(row)))
      .filter((row): row is EncounterScheduleSnapshot => row !== null);
  }

  async upsert(snapshot: EncounterScheduleSnapshot): Promise<EncounterScheduleSnapshot | null> {
    const result = await getPgExecutor(this.pool).query(
      `INSERT INTO encounter_schedule_snapshots (
         encounter_id, organization_id, competition_id, stage_id, home_team_id, away_team_id,
         scheduled_start_at, official_match_count
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ${ON_ENCOUNTER_CONFLICT}
       RETURNING encounter_id`,
      [
        snapshot.encounterId,
        snapshot.organizationId,
        snapshot.competitionId,
        snapshot.stageId,
        snapshot.homeTeamId,
        snapshot.awayTeamId,
        snapshot.scheduledStartAt.toISOString(),
        snapshot.officialMatchCount,
      ],
    );
    return result.rows[0] ? snapshot : null;
  }

  async upsertMany(snapshots: readonly EncounterScheduleSnapshot[]): Promise<void> {
    if (snapshots.length === 0) return;
    await getPgExecutor(this.pool).query(
      `INSERT INTO encounter_schedule_snapshots (
         encounter_id, organization_id, competition_id, stage_id, home_team_id, away_team_id,
         scheduled_start_at, official_match_count
       )
       SELECT * FROM UNNEST(
         $1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[],
         $7::timestamptz[], $8::int[]
       )
       ${ON_ENCOUNTER_CONFLICT}`,
      [
        snapshots.map((row) => row.encounterId),
        snapshots.map((row) => row.organizationId),
        snapshots.map((row) => row.competitionId),
        snapshots.map((row) => row.stageId),
        snapshots.map((row) => row.homeTeamId),
        snapshots.map((row) => row.awayTeamId),
        snapshots.map((row) => row.scheduledStartAt.toISOString()),
        snapshots.map((row) => row.officialMatchCount),
      ],
    );
  }

  async deleteByEncounterIds(encounterIds: readonly EncounterId[]): Promise<void> {
    if (encounterIds.length === 0) return;
    await getPgExecutor(this.pool).query(
      `DELETE FROM encounter_schedule_snapshots WHERE encounter_id = ANY($1::text[])`,
      [encounterIds],
    );
  }

  async findNextUpcomingByTeamIds(
    teamIds: readonly TeamId[],
    now: Date,
  ): Promise<UpcomingEncounter | null> {
    if (teamIds.length === 0) return null;
    const result = await getPgExecutor(this.pool).query(
      `SELECT encounter.encounter_id, encounter.organization_id, encounter.competition_id,
              encounter.stage_id, encounter.home_team_id, encounter.away_team_id,
              encounter.scheduled_start_at, encounter.official_match_count, upcoming.starts_at
       FROM encounter_schedule_snapshots AS encounter
       CROSS JOIN LATERAL (
         SELECT MIN(starts.start_at) AS starts_at
         FROM (
           SELECT encounter.scheduled_start_at AS start_at
           UNION ALL
           SELECT slot.scheduled_start_at
           FROM official_matches AS slot
           WHERE slot.encounter_id = encounter.encounter_id
             AND slot.organization_id = encounter.organization_id
             AND slot.slot <= encounter.official_match_count
         ) AS starts
         WHERE starts.start_at >= $2
       ) AS upcoming
       WHERE (encounter.home_team_id = ANY($1::text[]) OR encounter.away_team_id = ANY($1::text[]))
         AND encounter.stage_id IS NOT NULL
         AND upcoming.starts_at IS NOT NULL
       ORDER BY upcoming.starts_at ASC, encounter.encounter_id ASC
       LIMIT 1`,
      [teamIds, now.toISOString()],
    );
    if (!result.rows[0]) return null;
    const row = upcomingEncounterRowSchema.parse(result.rows[0]);
    const encounter = rehydrateEncounterScheduleSnapshot(row);
    return encounter && { encounter, startsAt: row.starts_at };
  }

  async listStartingBetween(
    input: Parameters<EncounterWindowReaderPort["listStartingBetween"]>[0],
  ): Promise<readonly EncounterScheduleSnapshot[]> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT encounter_id, organization_id, competition_id, stage_id, home_team_id, away_team_id,
              scheduled_start_at, official_match_count
       FROM encounter_schedule_snapshots AS encounter
       WHERE encounter.stage_id IS NOT NULL
         AND (
           (encounter.scheduled_start_at >= $1 AND encounter.scheduled_start_at <= $2)
           OR EXISTS (
             SELECT 1 FROM official_matches AS slot
             WHERE slot.encounter_id = encounter.encounter_id
               AND slot.organization_id = encounter.organization_id
               AND slot.slot <= encounter.official_match_count
               AND slot.scheduled_start_at >= $1
               AND slot.scheduled_start_at <= $2
           )
         )
         AND (
           $4::timestamptz IS NULL
           OR (encounter.scheduled_start_at, encounter.encounter_id) > ($4::timestamptz, $5::text)
         )
       ORDER BY encounter.scheduled_start_at ASC, encounter.encounter_id ASC
       LIMIT $3`,
      [
        input.from.toISOString(),
        input.to.toISOString(),
        input.limit,
        input.after?.scheduledStartAt.toISOString() ?? null,
        input.after?.encounterId ?? null,
      ],
    );
    return result.rows
      .map((row) => rehydrateEncounterScheduleSnapshot(encounterScheduleRowSchema.parse(row)))
      .filter((row): row is EncounterScheduleSnapshot => row !== null);
  }

  async listByOrganizationTeamsAndWindow(
    input: Parameters<EncounterWindowReaderPort["listByOrganizationTeamsAndWindow"]>[0],
  ): Promise<readonly EncounterScheduleSnapshot[]> {
    if (input.teamIds.length === 0) return [];
    const result = await getPgExecutor(this.pool).query(
      `SELECT encounter_id, organization_id, competition_id, stage_id, home_team_id, away_team_id,
              scheduled_start_at, official_match_count
       FROM encounter_schedule_snapshots AS encounter
       WHERE encounter.organization_id = $1
         AND (encounter.home_team_id = ANY($2::text[]) OR encounter.away_team_id = ANY($2::text[]))
         AND encounter.stage_id IS NOT NULL
         AND (
           (encounter.scheduled_start_at >= $3 AND encounter.scheduled_start_at <= $4)
           -- A slot moved on its own (#122) is found by its own start (#360).
           OR EXISTS (
             SELECT 1 FROM official_matches AS slot
             WHERE slot.encounter_id = encounter.encounter_id
               AND slot.organization_id = encounter.organization_id
               AND slot.slot <= encounter.official_match_count
               AND slot.scheduled_start_at >= $3
               AND slot.scheduled_start_at <= $4
           )
         )
       ORDER BY encounter.scheduled_start_at ASC, encounter.encounter_id ASC`,
      [input.organizationId, input.teamIds, input.from.toISOString(), input.to.toISOString()],
    );
    return result.rows
      .map((row) => rehydrateEncounterScheduleSnapshot(encounterScheduleRowSchema.parse(row)))
      .filter((row): row is EncounterScheduleSnapshot => row !== null);
  }
}

function rehydrateEncounterScheduleSnapshot(
  row: z.infer<typeof encounterScheduleRowSchema>,
): EncounterScheduleSnapshot | null {
  if (row.stage_id === null) return null;
  return {
    encounterId: asEncounterId(row.encounter_id),
    organizationId: asOrganizationId(row.organization_id),
    competitionId: asCompetitionId(row.competition_id),
    stageId: asFixtureStageId(row.stage_id),
    homeTeamId: asTeamId(row.home_team_id),
    awayTeamId: asTeamId(row.away_team_id),
    scheduledStartAt: row.scheduled_start_at,
    officialMatchCount: row.official_match_count,
  };
}
