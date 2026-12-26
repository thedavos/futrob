import type { ManualMatchCapture, ManualMatchCaptureRepository } from "@futrob/game-data";
import {
  asActorId,
  asCompetitionId,
  asEncounterId,
  asOrganizationId,
  asTeamId,
  compareTime,
  type EncounterId,
  type OrganizationId,
} from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { z } from "zod";
import { pgNullableTextSchema, pgTimestampSchema } from "@/adapters/persistence/pg-scalar.ts";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";

export class InMemoryManualMatchCaptureRepository implements ManualMatchCaptureRepository {
  private readonly rows: ManualMatchCapture[] = [];

  async addMany(captures: readonly ManualMatchCapture[]): Promise<void> {
    this.rows.push(...captures);
  }

  async listByEncounter(organizationId: OrganizationId, encounterId: EncounterId) {
    return this.rows
      .filter((row) => row.organizationId === organizationId && row.encounterId === encounterId)
      .sort(
        (left, right) =>
          compareTime(right.createdAt, left.createdAt) ||
          left.officialSlot - right.officialSlot ||
          (left.id < right.id ? -1 : 1),
      );
  }

  async findById(organizationId: OrganizationId, encounterId: EncounterId, id: string) {
    const rows = await this.listByEncounter(organizationId, encounterId);
    return rows.find((row) => row.id === id) ?? null;
  }
}

const count = z.number().int().nonnegative();
const captureRowSchema = z.object({
  id: z.string(),
  organization_id: z.string().transform(asOrganizationId),
  competition_id: z.string().transform(asCompetitionId),
  encounter_id: z.string().transform(asEncounterId),
  official_slot: z.union([z.literal(1), z.literal(2)]),
  home_team_id: z.string().transform(asTeamId),
  home_team_name: z.string(),
  home_goals: count,
  away_team_id: z.string().transform(asTeamId),
  away_team_name: z.string(),
  away_goals: count,
  players: z.array(
    z.object({
      playerProfileId: z.string(),
      teamId: z.string().transform(asTeamId),
      goals: count,
      assists: count,
      yellowCards: count,
      redCards: count,
    }),
  ),
  game_edition: z.string(),
  platform: z.string(),
  mode: z.string(),
  occurred_at: pgTimestampSchema,
  captured_by_actor_id: z.string().transform(asActorId),
  captured_by_team_id: pgNullableTextSchema,
  created_at: pgTimestampSchema,
});

export class PostgresManualMatchCaptureRepository implements ManualMatchCaptureRepository {
  constructor(private readonly pool: Pool) {}

  /** At most one capture per official slot of one Encounter reaches here. */
  async addMany(captures: readonly ManualMatchCapture[]): Promise<void> {
    for (const capture of captures) {
      await getPgExecutor(this.pool).query(
        `INSERT INTO manual_match_captures (
           id, organization_id, competition_id, encounter_id, official_slot,
           home_team_id, home_team_name, home_goals, away_team_id, away_team_name, away_goals,
           players, game_edition, platform, mode, occurred_at, captured_by_actor_id,
           captured_by_team_id, created_at
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13, $14, $15, $16, $17,
           $18, $19
         )`,
        [
          capture.id,
          capture.organizationId,
          capture.competitionId,
          capture.encounterId,
          capture.officialSlot,
          capture.home.teamId,
          capture.home.name,
          capture.home.goals,
          capture.away.teamId,
          capture.away.name,
          capture.away.goals,
          JSON.stringify(capture.players),
          capture.game.edition,
          capture.game.platform,
          capture.game.mode,
          capture.occurredAt.toISOString(),
          capture.capturedByActorId,
          capture.capturedByTeamId,
          capture.createdAt.toISOString(),
        ],
      );
    }
  }

  async listByEncounter(
    organizationId: OrganizationId,
    encounterId: EncounterId,
  ): Promise<readonly ManualMatchCapture[]> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT * FROM manual_match_captures
       WHERE organization_id = $1 AND encounter_id = $2
       ORDER BY created_at DESC, official_slot, id`,
      [organizationId, encounterId],
    );
    return result.rows.map((row) => rehydrateCapture(captureRowSchema.parse(row)));
  }

  async findById(
    organizationId: OrganizationId,
    encounterId: EncounterId,
    id: string,
  ): Promise<ManualMatchCapture | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT * FROM manual_match_captures
       WHERE id = $1 AND organization_id = $2 AND encounter_id = $3`,
      [id, organizationId, encounterId],
    );
    const row = result.rows[0];
    return row ? rehydrateCapture(captureRowSchema.parse(row)) : null;
  }
}

function rehydrateCapture(row: z.infer<typeof captureRowSchema>): ManualMatchCapture {
  return {
    id: row.id,
    organizationId: row.organization_id,
    competitionId: row.competition_id,
    encounterId: row.encounter_id,
    officialSlot: row.official_slot,
    home: { teamId: row.home_team_id, name: row.home_team_name, goals: row.home_goals },
    away: { teamId: row.away_team_id, name: row.away_team_name, goals: row.away_goals },
    players: row.players,
    game: { edition: row.game_edition, platform: row.platform, mode: row.mode },
    occurredAt: row.occurred_at,
    capturedByActorId: row.captured_by_actor_id,
    capturedByTeamId: row.captured_by_team_id === null ? null : asTeamId(row.captured_by_team_id),
    createdAt: row.created_at,
  };
}
