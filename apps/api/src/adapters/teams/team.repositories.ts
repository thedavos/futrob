import type { OrganizationId, TeamId } from "@futrob/shared-kernel";
import type { Team, TeamRepository } from "@futrob/teams";
import type { Pool } from "pg";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";
import { rehydrateTeam } from "./team-roster-rows.ts";

export class InMemoryTeamRepository implements TeamRepository {
  readonly rows = new Map<TeamId, Team>();

  async findById(organizationId: OrganizationId, teamId: TeamId): Promise<Team | null> {
    const team = this.rows.get(teamId) ?? null;
    return team?.organizationId === organizationId ? team : null;
  }

  async findByIds(
    organizationId: OrganizationId,
    teamIds: readonly TeamId[],
  ): Promise<readonly Team[]> {
    const unique = [...new Set(teamIds)];
    return unique.flatMap((teamId) => {
      const team = this.rows.get(teamId);
      return team?.organizationId === organizationId ? [team] : [];
    });
  }

  async findByCreationKey(creationKey: string): Promise<Team | null> {
    return [...this.rows.values()].find((row) => row.creationKey === creationKey) ?? null;
  }

  async listByOrganization(organizationId: OrganizationId) {
    return [...this.rows.values()]
      .filter((team) => team.organizationId === organizationId)
      .sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  async listByOrganizationPage(
    organizationId: OrganizationId,
    input: {
      readonly limit: number;
      readonly after?: { readonly name: string; readonly id: TeamId };
    },
  ): Promise<{ readonly items: readonly Team[]; readonly hasMore: boolean }> {
    const ordered = await this.listByOrganization(organizationId);
    const remaining = input.after
      ? ordered.filter((team) => {
          const byName = team.name.localeCompare(input.after!.name);
          if (byName !== 0) return byName > 0;
          return team.id > input.after!.id;
        })
      : ordered;
    return {
      items: remaining.slice(0, input.limit),
      hasMore: remaining.length > input.limit,
    };
  }

  async countByOrganization(organizationId: OrganizationId): Promise<number> {
    let count = 0;
    for (const team of this.rows.values()) {
      if (team.organizationId === organizationId) count += 1;
    }
    return count;
  }

  async save(team: Team): Promise<Team> {
    this.rows.set(team.id, team);
    return team;
  }
}

export class PostgresTeamRepository implements TeamRepository {
  constructor(private readonly pool: Pool) {}

  async findById(organizationId: OrganizationId, teamId: TeamId): Promise<Team | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT id, organization_id, name, created_at, created_by_actor_id, creation_key
       FROM teams WHERE id = $1 AND organization_id = $2`,
      [teamId, organizationId],
    );
    return result.rows[0] ? rehydrateTeam(result.rows[0]) : null;
  }

  async findByIds(
    organizationId: OrganizationId,
    teamIds: readonly TeamId[],
  ): Promise<readonly Team[]> {
    const unique = [...new Set(teamIds)];
    if (unique.length === 0) return [];
    const result = await getPgExecutor(this.pool).query(
      `SELECT id, organization_id, name, created_at, created_by_actor_id, creation_key
       FROM teams WHERE organization_id = $1 AND id = ANY($2::text[])`,
      [organizationId, unique],
    );
    return result.rows.map(rehydrateTeam);
  }

  async findByCreationKey(creationKey: string): Promise<Team | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT id, organization_id, name, created_at, created_by_actor_id, creation_key
       FROM teams WHERE creation_key = $1`,
      [creationKey],
    );
    return result.rows[0] ? rehydrateTeam(result.rows[0]) : null;
  }

  async save(team: Team): Promise<Team> {
    const result = await getPgExecutor(this.pool).query(
      `INSERT INTO teams (
         id, organization_id, name, created_at, created_by_actor_id, creation_key
       ) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name
       RETURNING id, organization_id, name, created_at, created_by_actor_id, creation_key`,
      [
        team.id,
        team.organizationId,
        team.name,
        team.createdAt.toISOString(),
        team.createdByActorId,
        team.creationKey,
      ],
    );
    return rehydrateTeam(result.rows[0]);
  }

  async listByOrganization(organizationId: OrganizationId) {
    const result = await getPgExecutor(this.pool).query(
      `SELECT id, organization_id, name, created_at, created_by_actor_id, creation_key
       FROM teams WHERE organization_id = $1 ORDER BY name ASC, id ASC`,
      [organizationId],
    );
    return result.rows.map(rehydrateTeam);
  }

  async listByOrganizationPage(
    organizationId: OrganizationId,
    input: {
      readonly limit: number;
      readonly after?: { readonly name: string; readonly id: TeamId };
    },
  ): Promise<{ readonly items: readonly Team[]; readonly hasMore: boolean }> {
    const fetchLimit = input.limit + 1;
    const result = input.after
      ? await getPgExecutor(this.pool).query(
          `SELECT id, organization_id, name, created_at, created_by_actor_id, creation_key
           FROM teams
           WHERE organization_id = $1 AND (name, id) > ($2, $3)
           ORDER BY name ASC, id ASC
           LIMIT $4`,
          [organizationId, input.after.name, input.after.id, fetchLimit],
        )
      : await getPgExecutor(this.pool).query(
          `SELECT id, organization_id, name, created_at, created_by_actor_id, creation_key
           FROM teams
           WHERE organization_id = $1
           ORDER BY name ASC, id ASC
           LIMIT $2`,
          [organizationId, fetchLimit],
        );
    const rows = result.rows.map(rehydrateTeam);
    return {
      items: rows.slice(0, input.limit),
      hasMore: rows.length > input.limit,
    };
  }

  async countByOrganization(organizationId: OrganizationId): Promise<number> {
    const result = await getPgExecutor(this.pool).query<{ team_count: number }>(
      `SELECT COUNT(*)::int AS team_count FROM teams WHERE organization_id = $1`,
      [organizationId],
    );
    return result.rows[0]?.team_count ?? 0;
  }
}
