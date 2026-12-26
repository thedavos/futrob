import type {
  OfficialResult,
  OfficialResultRepository,
  OfficialResultScoreSummary,
} from "@futrob/results";
import type { CompetitionId, EncounterId, OrganizationId } from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";
import {
  normalizeOfficialResult,
  officialResultRowSchema,
  officialResultScoreRowSchema,
  projectOfficialResultScoreSummary,
  rehydrateOfficialResult,
  rehydrateOfficialResultScoreSummary,
} from "./official-result-rows.ts";

export { InMemoryOfficialMatchSelectionRepository } from "./official-selection.in-memory.ts";
export type { InMemoryReferenceClaim } from "./official-selection.in-memory.ts";
export { PostgresOfficialMatchSelectionRepository } from "./official-selection.postgres.ts";

export class InMemoryOfficialResultRepository implements OfficialResultRepository {
  rows: OfficialResult[] = [];

  async append(result: OfficialResult): Promise<OfficialResult> {
    if (
      this.rows.some(
        (row) =>
          row.id === result.id ||
          (row.encounterId === result.encounterId && row.revision === result.revision),
      )
    ) {
      throw new Error(
        `Official result revision ${result.revision} already exists for encounter ${result.encounterId}`,
      );
    }
    const stored = normalizeOfficialResult(result);
    this.rows.push(stored);
    return stored;
  }

  async markVoided(officialResultId: string): Promise<OfficialResult | null> {
    const row = this.rows.find((candidate) => candidate.id === officialResultId);
    if (!row) return null;
    if (row.status === "voided") return row;
    const voided = { ...row, status: "voided" as const };
    this.rows = this.rows.map((candidate) => (candidate.id === voided.id ? voided : candidate));
    return voided;
  }

  async hasApprovedAmong(encounterIds: readonly EncounterId[]): Promise<boolean> {
    return this.rows.some(
      (row) => row.status === "approved" && encounterIds.includes(row.encounterId),
    );
  }

  async findApprovedByEncounter(encounterId: EncounterId): Promise<OfficialResult | null> {
    return (
      [...this.rows]
        .filter((row) => row.encounterId === encounterId && row.status === "approved")
        .sort((a, b) => b.revision - a.revision)[0] ?? null
    );
  }

  async findById(officialResultId: string): Promise<OfficialResult | null> {
    return this.rows.find((row) => row.id === officialResultId) ?? null;
  }

  async findLatestByEncounter(encounterId: EncounterId): Promise<OfficialResult | null> {
    return (
      this.rows
        .filter((row) => row.encounterId === encounterId)
        .sort((left, right) => right.revision - left.revision)[0] ?? null
    );
  }

  async listByCompetition(
    competitionId: CompetitionId,
    organizationId?: OrganizationId,
  ): Promise<OfficialResult[]> {
    return this.rows.filter(
      (row) =>
        row.competitionId === competitionId &&
        (organizationId === undefined || row.organizationId === organizationId),
    );
  }

  async listScoresByCompetition(
    competitionId: CompetitionId,
    organizationId?: OrganizationId,
    options?: { readonly includeVoided: boolean },
  ): Promise<OfficialResultScoreSummary[]> {
    return this.rows
      .filter(
        (row) =>
          row.competitionId === competitionId &&
          (organizationId === undefined || row.organizationId === organizationId) &&
          (options?.includeVoided || row.status === "approved"),
      )
      .map(projectOfficialResultScoreSummary);
  }

  async listScoresByEncounters(
    competitionId: CompetitionId,
    encounterIds: readonly EncounterId[],
    organizationId?: OrganizationId,
  ): Promise<OfficialResultScoreSummary[]> {
    if (encounterIds.length === 0) return [];
    const wanted = new Set(encounterIds);
    return this.rows
      .filter(
        (row) =>
          row.competitionId === competitionId &&
          wanted.has(row.encounterId) &&
          (organizationId === undefined || row.organizationId === organizationId) &&
          row.status === "approved",
      )
      .map(projectOfficialResultScoreSummary);
  }

  async listByEncounter(encounterId: EncounterId): Promise<OfficialResult[]> {
    return this.rows
      .filter((row) => row.encounterId === encounterId)
      .sort((left, right) => left.revision - right.revision);
  }
}

const RESULT_COLUMNS = `id, encounter_id, organization_id, competition_id, revision, status,
  slots, approved_at, approved_by, selection_id, proposal_id, approval_basis,
  administrative_kind, administrative_winning_team_id`;

export class PostgresOfficialResultRepository implements OfficialResultRepository {
  constructor(private readonly pool: Pool) {}

  async append(result: OfficialResult): Promise<OfficialResult> {
    await getPgExecutor(this.pool).query(
      `INSERT INTO official_results (
         id, encounter_id, organization_id, competition_id, revision, status,
         slots, approved_at, approved_by, selection_id, proposal_id, approval_basis,
         administrative_kind, administrative_winning_team_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, $13, $14)`,
      [
        result.id,
        result.encounterId,
        result.organizationId,
        result.competitionId,
        result.revision,
        result.status,
        JSON.stringify(
          result.slots.map((slot) => ({
            ...slot,
            occurredAt: slot.occurredAt.toISOString(),
          })),
        ),
        result.approvedAt.toISOString(),
        result.approvedBy,
        result.selectionId ?? null,
        result.proposalId ?? null,
        result.approvalBasis ?? null,
        result.administrativeDecision?.kind ?? null,
        result.administrativeDecision?.winningTeamId ?? null,
      ],
    );
    return normalizeOfficialResult(result);
  }

  async markVoided(officialResultId: string): Promise<OfficialResult | null> {
    const result = await getPgExecutor(this.pool).query(
      `UPDATE official_results
       SET status = 'voided'
       WHERE id = $1 AND status = 'approved'
       RETURNING ${RESULT_COLUMNS}`,
      [officialResultId],
    );
    const row = result.rows[0];
    return row
      ? rehydrateOfficialResult(officialResultRowSchema.parse(row))
      : this.findById(officialResultId);
  }

  async hasApprovedAmong(encounterIds: readonly EncounterId[]): Promise<boolean> {
    if (encounterIds.length === 0) return false;
    const result = await getPgExecutor(this.pool).query(
      `SELECT 1 FROM official_results
       WHERE encounter_id = ANY($1::text[]) AND status = 'approved'
       LIMIT 1`,
      [encounterIds],
    );
    return result.rows.length > 0;
  }

  async findApprovedByEncounter(encounterId: EncounterId): Promise<OfficialResult | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT ${RESULT_COLUMNS}
       FROM official_results
       WHERE encounter_id = $1 AND status = 'approved'
       ORDER BY revision DESC
       LIMIT 1`,
      [encounterId],
    );
    const row = result.rows[0];
    return row ? rehydrateOfficialResult(officialResultRowSchema.parse(row)) : null;
  }

  async findById(officialResultId: string): Promise<OfficialResult | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT ${RESULT_COLUMNS}
       FROM official_results
       WHERE id = $1`,
      [officialResultId],
    );
    const row = result.rows[0];
    return row ? rehydrateOfficialResult(officialResultRowSchema.parse(row)) : null;
  }

  async findLatestByEncounter(encounterId: EncounterId): Promise<OfficialResult | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT ${RESULT_COLUMNS}
       FROM official_results
       WHERE encounter_id = $1
       ORDER BY revision DESC
       LIMIT 1`,
      [encounterId],
    );
    const row = result.rows[0];
    return row ? rehydrateOfficialResult(officialResultRowSchema.parse(row)) : null;
  }

  async listByCompetition(
    competitionId: CompetitionId,
    organizationId?: OrganizationId,
  ): Promise<OfficialResult[]> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT ${RESULT_COLUMNS}
       FROM official_results
       WHERE competition_id = $1 AND ($2::text IS NULL OR organization_id = $2)
       ORDER BY encounter_id, revision`,
      [competitionId, organizationId ?? null],
    );
    return result.rows.map((row) => rehydrateOfficialResult(officialResultRowSchema.parse(row)));
  }

  async listScoresByCompetition(
    competitionId: CompetitionId,
    organizationId?: OrganizationId,
    options?: { readonly includeVoided: boolean },
  ): Promise<OfficialResultScoreSummary[]> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT
         r.encounter_id,
         r.revision,
         r.status,
         r.administrative_kind,
         r.administrative_winning_team_id,
         COALESCE(
           (
             SELECT jsonb_agg(
               jsonb_build_object(
                 'officialSlot', slot->'officialSlot',
                 'homeTeamId', slot->'homeTeamId',
                 'awayTeamId', slot->'awayTeamId',
                 'homeGoals', slot->'homeGoals',
                 'awayGoals', slot->'awayGoals'
               )
             )
             FROM jsonb_array_elements(r.slots) AS slot
           ),
           '[]'::jsonb
         ) AS score_slots
       FROM official_results AS r
       WHERE r.competition_id = $1
         AND ($2::text IS NULL OR r.organization_id = $2)
         AND ($3::boolean OR r.status = 'approved')
       ORDER BY r.encounter_id, r.revision`,
      [competitionId, organizationId ?? null, options?.includeVoided ?? false],
    );
    return result.rows.map((row) =>
      rehydrateOfficialResultScoreSummary(officialResultScoreRowSchema.parse(row)),
    );
  }

  async listScoresByEncounters(
    competitionId: CompetitionId,
    encounterIds: readonly EncounterId[],
    organizationId?: OrganizationId,
  ): Promise<OfficialResultScoreSummary[]> {
    if (encounterIds.length === 0) return [];
    const unique = [...new Set(encounterIds)];
    const result = await getPgExecutor(this.pool).query(
      `SELECT
         r.encounter_id,
         r.revision,
         r.status,
         r.administrative_kind,
         r.administrative_winning_team_id,
         COALESCE(
           (
             SELECT jsonb_agg(
               jsonb_build_object(
                 'officialSlot', slot->'officialSlot',
                 'homeTeamId', slot->'homeTeamId',
                 'awayTeamId', slot->'awayTeamId',
                 'homeGoals', slot->'homeGoals',
                 'awayGoals', slot->'awayGoals'
               )
             )
             FROM jsonb_array_elements(r.slots) AS slot
           ),
           '[]'::jsonb
         ) AS score_slots
       FROM official_results AS r
       WHERE r.competition_id = $1
         AND r.encounter_id = ANY($2::text[])
         AND ($3::text IS NULL OR r.organization_id = $3)
         AND r.status = 'approved'
       ORDER BY r.encounter_id, r.revision`,
      [competitionId, unique, organizationId ?? null],
    );
    return result.rows.map((row) =>
      rehydrateOfficialResultScoreSummary(officialResultScoreRowSchema.parse(row)),
    );
  }

  async listByEncounter(encounterId: EncounterId): Promise<OfficialResult[]> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT ${RESULT_COLUMNS}
       FROM official_results
       WHERE encounter_id = $1
       ORDER BY revision`,
      [encounterId],
    );
    return result.rows.map((row) => rehydrateOfficialResult(officialResultRowSchema.parse(row)));
  }
}
