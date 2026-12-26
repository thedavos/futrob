import { competitionEntryStatusSchema } from "@futrob/api-contracts";
import {
  Panic,
  asCompetitionId,
  asOrganizationId,
  asTeamId,
  compareTime,
  type CompetitionId,
  type OrganizationId,
  type TeamId,
} from "@futrob/shared-kernel";
import type { CompetitionEntry, CompetitionEntryRepository } from "@futrob/competitions";
import type { Pool } from "pg";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";

type CompetitionTeamRef = Pick<CompetitionEntry, "organizationId" | "competitionId" | "teamId">;

export class InMemoryCompetitionEntryRepository implements CompetitionEntryRepository {
  readonly rows = new Map<string, CompetitionEntry>();

  async findById(
    organizationId: OrganizationId,
    entryId: string,
  ): Promise<CompetitionEntry | null> {
    const entry = this.rows.get(entryId) ?? null;
    return entry?.organizationId === organizationId ? entry : null;
  }

  async findByCompetitionAndTeam(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
    teamId: TeamId,
  ): Promise<CompetitionEntry | null> {
    return (
      [...this.rows.values()].find(
        (row) =>
          row.organizationId === organizationId &&
          row.competitionId === competitionId &&
          row.teamId === teamId,
      ) ?? null
    );
  }

  async findByCreationKey(creationKey: string): Promise<CompetitionEntry | null> {
    return [...this.rows.values()].find((row) => row.creationKey === creationKey) ?? null;
  }

  async save(entry: CompetitionEntry): Promise<CompetitionEntry> {
    this.rows.set(entry.id, entry);
    return entry;
  }

  async countApprovedByCompetition(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
  ): Promise<number> {
    let count = 0;
    for (const entry of this.rows.values()) {
      if (
        entry.organizationId === organizationId &&
        entry.competitionId === competitionId &&
        entry.status === "approved"
      )
        count += 1;
    }
    return count;
  }

  async listByCompetition(organizationId: OrganizationId, competitionId: CompetitionId) {
    return [...this.rows.values()]
      .filter(
        (entry) => entry.organizationId === organizationId && entry.competitionId === competitionId,
      )
      .sort(
        (a, b) => compareTime(a.createdAt, b.createdAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
      );
  }

  async listByCompetitionAndTeams(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
    teamIds: readonly TeamId[],
  ) {
    return [...this.rows.values()].filter(
      (entry) =>
        entry.organizationId === organizationId &&
        entry.competitionId === competitionId &&
        teamIds.includes(entry.teamId),
    );
  }

  async listByCompetitions(
    organizationId: OrganizationId,
    competitionIds: readonly CompetitionId[],
  ) {
    const competitionSet = new Set(competitionIds);
    if (competitionSet.size === 0) return [];
    return [...this.rows.values()]
      .filter(
        (entry) =>
          entry.organizationId === organizationId && competitionSet.has(entry.competitionId),
      )
      .sort(
        (a, b) => compareTime(a.createdAt, b.createdAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
      );
  }

  async listByCompetitionTeams(refs: readonly CompetitionTeamRef[]) {
    const found = new Set<CompetitionEntry>();
    for (const ref of refs) {
      const entry = await this.findByCompetitionAndTeam(
        ref.organizationId,
        ref.competitionId,
        ref.teamId,
      );
      if (entry) found.add(entry);
    }
    return [...found];
  }

  async listApprovedTeamIdsByCompetition(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
  ): Promise<readonly TeamId[]> {
    return [...this.rows.values()]
      .filter(
        (entry) =>
          entry.organizationId === organizationId &&
          entry.competitionId === competitionId &&
          entry.status === "approved",
      )
      .map((entry) => entry.teamId);
  }

  async remove(organizationId: OrganizationId, entryId: string): Promise<boolean> {
    const entry = this.rows.get(entryId);
    return entry?.organizationId === organizationId ? this.rows.delete(entryId) : false;
  }
}

export class PostgresCompetitionEntryRepository implements CompetitionEntryRepository {
  constructor(private readonly pool: Pool) {}

  async findById(
    organizationId: OrganizationId,
    entryId: string,
  ): Promise<CompetitionEntry | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT id, organization_id, competition_id, team_id, status, created_at, creation_key
       FROM competition_entries WHERE id = $1 AND organization_id = $2`,
      [entryId, organizationId],
    );
    return result.rows[0] ? rehydrateEntry(result.rows[0]) : null;
  }

  async findByCompetitionAndTeam(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
    teamId: TeamId,
  ): Promise<CompetitionEntry | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT id, organization_id, competition_id, team_id, status, created_at, creation_key
       FROM competition_entries
       WHERE organization_id = $1 AND competition_id = $2 AND team_id = $3`,
      [organizationId, competitionId, teamId],
    );
    return result.rows[0] ? rehydrateEntry(result.rows[0]) : null;
  }

  async findByCreationKey(creationKey: string): Promise<CompetitionEntry | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT id, organization_id, competition_id, team_id, status, created_at, creation_key
       FROM competition_entries WHERE creation_key = $1`,
      [creationKey],
    );
    return result.rows[0] ? rehydrateEntry(result.rows[0]) : null;
  }

  async save(entry: CompetitionEntry): Promise<CompetitionEntry> {
    const result = await getPgExecutor(this.pool).query(
      `INSERT INTO competition_entries (
         id, organization_id, competition_id, team_id, status, created_at, creation_key
       ) VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (competition_id, team_id) DO UPDATE
       SET status = CASE
         WHEN competition_entries.status = 'pending' AND EXCLUDED.status IN ('approved', 'rejected')
         THEN EXCLUDED.status
         ELSE competition_entries.status
       END
       RETURNING id, organization_id, competition_id, team_id, status, created_at, creation_key`,
      [
        entry.id,
        entry.organizationId,
        entry.competitionId,
        entry.teamId,
        entry.status,
        entry.createdAt.toISOString(),
        entry.creationKey,
      ],
    );
    return rehydrateEntry(result.rows[0]);
  }

  async countApprovedByCompetition(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
  ): Promise<number> {
    const result = await getPgExecutor(this.pool).query<{ approved_count: number }>(
      `SELECT COUNT(*)::int AS approved_count FROM competition_entries
       WHERE organization_id = $1 AND competition_id = $2 AND status = 'approved'`,
      [organizationId, competitionId],
    );
    const row = result.rows[0];
    if (!row) throw new Panic("Missing competition entry count");
    return row.approved_count;
  }

  async listByCompetition(organizationId: OrganizationId, competitionId: CompetitionId) {
    const result = await getPgExecutor(this.pool).query(
      `SELECT id, organization_id, competition_id, team_id, status, created_at, creation_key
       FROM competition_entries
       WHERE organization_id = $1 AND competition_id = $2
       ORDER BY date_trunc('milliseconds', created_at) ASC, id ASC`,
      [organizationId, competitionId],
    );
    return result.rows.map(rehydrateEntry);
  }

  async listByCompetitionAndTeams(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
    teamIds: readonly TeamId[],
  ) {
    const unique = [...new Set(teamIds)];
    if (unique.length === 0) return [];
    const result = await getPgExecutor(this.pool).query(
      `SELECT id, organization_id, competition_id, team_id, status, created_at, creation_key
       FROM competition_entries
       WHERE organization_id = $1 AND competition_id = $2 AND team_id = ANY($3::text[])`,
      [organizationId, competitionId, unique],
    );
    return result.rows.map(rehydrateEntry);
  }

  async listByCompetitions(
    organizationId: OrganizationId,
    competitionIds: readonly CompetitionId[],
  ) {
    const unique = [...new Set(competitionIds)];
    if (unique.length === 0) return [];
    const result = await getPgExecutor(this.pool).query(
      `SELECT id, organization_id, competition_id, team_id, status, created_at, creation_key
       FROM competition_entries
       WHERE organization_id = $1 AND competition_id = ANY($2::text[])
       ORDER BY date_trunc('milliseconds', created_at) ASC, id ASC`,
      [organizationId, unique],
    );
    return result.rows.map(rehydrateEntry);
  }

  async listByCompetitionTeams(refs: readonly CompetitionTeamRef[]) {
    if (refs.length === 0) return [];
    const result = await getPgExecutor(this.pool).query(
      `SELECT id, organization_id, competition_id, team_id, status, created_at, creation_key
       FROM competition_entries
       WHERE (organization_id, competition_id, team_id) IN (
         SELECT * FROM UNNEST($1::text[], $2::text[], $3::text[])
       )`,
      [
        refs.map((ref) => ref.organizationId),
        refs.map((ref) => ref.competitionId),
        refs.map((ref) => ref.teamId),
      ],
    );
    return result.rows.map(rehydrateEntry);
  }

  async listApprovedTeamIdsByCompetition(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
  ): Promise<readonly TeamId[]> {
    const result = await getPgExecutor(this.pool).query<{ team_id: string }>(
      `SELECT team_id
       FROM competition_entries
       WHERE organization_id = $1 AND competition_id = $2 AND status = 'approved'
       ORDER BY created_at ASC`,
      [organizationId, competitionId],
    );
    return result.rows.map((row) => asTeamId(row.team_id));
  }

  async remove(organizationId: OrganizationId, entryId: string): Promise<boolean> {
    const result = await getPgExecutor(this.pool).query(
      `DELETE FROM competition_entries WHERE organization_id = $1 AND id = $2`,
      [organizationId, entryId],
    );
    return (result.rowCount ?? 0) > 0;
  }
}

function rehydrateEntry(row: {
  id: string;
  organization_id: string;
  competition_id: string;
  team_id: string;
  status: string;
  created_at: Date | string;
  creation_key: string | null;
}): CompetitionEntry {
  return {
    id: row.id,
    organizationId: asOrganizationId(row.organization_id),
    competitionId: asCompetitionId(row.competition_id),
    teamId: asTeamId(row.team_id),
    status: competitionEntryStatusSchema.parse(row.status),
    createdAt: new Date(row.created_at),
    creationKey: row.creation_key,
  };
}
