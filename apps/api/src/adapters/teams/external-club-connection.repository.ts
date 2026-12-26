import { gameDataProviderKeyQuerySchema } from "@futrob/api-contracts";
import { asTeamId, Panic, type OrganizationId, type TeamId } from "@futrob/shared-kernel";
import {
  isSameExternalClub,
  type ExternalClubConnection,
  type ExternalClubConnectionDraft,
  type ExternalClubConnectionRepository,
  type ExternalClubCrestRepository,
  type ExternalClubCrestRequest,
  type ExternalClubIdentity,
  type ExternalClubTeamReaderPort,
  type TeamRepository,
} from "@futrob/teams";
import type { Pool } from "pg";
import { InMemoryTeamRepository } from "./team.repositories.ts";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";

/** Where a connection's crest lookup stands: which save it is, and whether it was answered. */
interface CrestCheckState {
  readonly revision: number;
  readonly pending: boolean;
  readonly checkedAt: Date | null;
}

export class InMemoryExternalClubConnectionRepository
  implements ExternalClubConnectionRepository, ExternalClubCrestRepository
{
  constructor(
    private readonly teams: Pick<TeamRepository, "findByIds"> = new InMemoryTeamRepository(),
  ) {}

  readonly rows = new Map<TeamId, ExternalClubConnection>();
  private readonly crestChecks = new Map<TeamId, CrestCheckState>();

  async findByTeam(teamId: TeamId): Promise<ExternalClubConnection | null> {
    return this.rows.get(teamId) ?? null;
  }

  async findByTeams(organizationId: OrganizationId, teamIds: readonly TeamId[]) {
    const found = new Map<TeamId, ExternalClubConnection>();
    for (const { id: teamId } of await this.teams.findByIds(organizationId, teamIds)) {
      const row = this.rows.get(teamId);
      if (row) found.set(teamId, row);
    }
    return found;
  }

  async upsert(draft: ExternalClubConnectionDraft): Promise<ExternalClubConnection> {
    const previous = this.rows.get(draft.teamId);
    const sameClub = previous !== undefined && isSameExternalClub(previous, draft);
    this.crestChecks.set(draft.teamId, {
      revision: (this.crestChecks.get(draft.teamId)?.revision ?? 0) + 1,
      pending: true,
      checkedAt: null,
    });
    const connection: ExternalClubConnection = {
      teamId: draft.teamId,
      providerKey: draft.providerKey,
      externalClubId: draft.externalClubId,
      externalClubName: draft.externalClubName,
      gameEdition: draft.gameEdition,
      platform: draft.platform,
      crestAssetId: sameClub ? previous.crestAssetId : null,
    };
    this.rows.set(connection.teamId, connection);
    return connection;
  }

  async listDueForCrestCheck(
    input: Parameters<ExternalClubCrestRepository["listDueForCrestCheck"]>[0],
  ): Promise<readonly ExternalClubCrestRequest[]> {
    const state = (teamId: TeamId) => this.crestChecks.get(teamId) ?? INITIAL_CREST_CHECK;
    const checkedAt = (teamId: TeamId) => state(teamId).checkedAt?.getTime() ?? -Infinity;
    return [...this.rows.values()]
      .filter(
        (row) =>
          input.providerKeys.includes(row.providerKey) &&
          (state(row.teamId).pending || row.crestAssetId === null) &&
          checkedAt(row.teamId) < input.checkedBefore.getTime(),
      )
      .sort(
        (left, right) =>
          checkedAt(left.teamId) - checkedAt(right.teamId) ||
          left.teamId.localeCompare(right.teamId),
      )
      .slice(0, input.limit)
      .map((row) => ({ ...identityOf(row), revision: state(row.teamId).revision }));
  }

  async recordCrestCheck(
    input: Parameters<ExternalClubCrestRepository["recordCrestCheck"]>[0],
  ): Promise<boolean> {
    const current = this.rows.get(input.club.teamId);
    const state = this.crestChecks.get(input.club.teamId) ?? INITIAL_CREST_CHECK;
    if (!current || !isSameExternalClub(current, input.club)) return false;
    if (state.revision !== input.club.revision) return false;
    if (state.checkedAt && state.checkedAt > input.checkedAt) return false;
    const answered = input.answer.kind === "answered";
    this.crestChecks.set(current.teamId, {
      revision: state.revision,
      pending: state.pending && !answered,
      checkedAt: input.checkedAt,
    });
    if (input.answer.kind === "answered") {
      this.rows.set(current.teamId, { ...current, crestAssetId: input.answer.crestAssetId });
    }
    return true;
  }
}

/** A row saved before crests existed: never checked, due at once. */
const INITIAL_CREST_CHECK: CrestCheckState = { revision: 0, pending: true, checkedAt: null };

/** In ON CONFLICT: the stored row (`connection`) names the same club as the new one. */
const SAME_CLUB = `connection.provider_key = EXCLUDED.provider_key
  AND connection.external_club_id = EXCLUDED.external_club_id
  AND connection.game_edition = EXCLUDED.game_edition
  AND connection.platform = EXCLUDED.platform`;

const CONNECTION_COLUMNS = `team_id, provider_key, external_club_id, external_club_name,
  game_edition, platform, crest_asset_id`;

export class PostgresExternalClubConnectionRepository
  implements ExternalClubConnectionRepository, ExternalClubCrestRepository
{
  constructor(private readonly pool: Pool) {}

  async findByTeam(teamId: TeamId): Promise<ExternalClubConnection | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT ${CONNECTION_COLUMNS}
       FROM team_external_club_connections WHERE team_id = $1`,
      [teamId],
    );
    return result.rows[0] ? rehydrate(result.rows[0]) : null;
  }

  async findByTeams(organizationId: OrganizationId, teamIds: readonly TeamId[]) {
    const found = new Map<TeamId, ExternalClubConnection>();
    if (teamIds.length === 0) return found;
    const result = await getPgExecutor(this.pool).query(
      `SELECT ${CONNECTION_COLUMNS} FROM team_external_club_connections
       WHERE team_id = ANY($2::text[])
         AND team_id IN (SELECT id FROM teams WHERE organization_id = $1)`,
      [organizationId, teamIds],
    );
    for (const row of result.rows) {
      const connection = rehydrate(row);
      found.set(connection.teamId, connection);
    }
    return found;
  }

  /**
   * The crest survives only while the identity of the club is unchanged. Every save is a new
   * revision with a lookup pending, so the batch checks the crest again while the verified one
   * stays on the page.
   */
  async upsert(connection: ExternalClubConnectionDraft): Promise<ExternalClubConnection> {
    const result = await getPgExecutor(this.pool).query(
      `INSERT INTO team_external_club_connections AS connection (
         team_id, provider_key, external_club_id, external_club_name,
         game_edition, platform
       ) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (team_id) DO UPDATE SET
         provider_key = EXCLUDED.provider_key,
         external_club_id = EXCLUDED.external_club_id,
         external_club_name = EXCLUDED.external_club_name,
         game_edition = EXCLUDED.game_edition,
         platform = EXCLUDED.platform,
         crest_asset_id = CASE WHEN ${SAME_CLUB} THEN connection.crest_asset_id END,
         crest_checked_at = NULL,
         crest_revision = connection.crest_revision + 1,
         crest_pending = TRUE
       RETURNING ${CONNECTION_COLUMNS}`,
      [
        connection.teamId,
        connection.providerKey,
        connection.externalClubId,
        connection.externalClubName,
        connection.gameEdition,
        connection.platform,
      ],
    );
    return rehydrate(result.rows[0]);
  }

  async listDueForCrestCheck(
    input: Parameters<ExternalClubCrestRepository["listDueForCrestCheck"]>[0],
  ): Promise<readonly ExternalClubCrestRequest[]> {
    if (input.providerKeys.length === 0 || input.limit <= 0) return [];
    const result = await getPgExecutor(this.pool).query(
      `SELECT ${CONNECTION_COLUMNS}, crest_revision
       FROM team_external_club_connections
       WHERE provider_key = ANY($1::text[])
         AND (crest_pending OR crest_asset_id IS NULL)
         AND (crest_checked_at IS NULL OR crest_checked_at < $2)
       ORDER BY crest_checked_at ASC NULLS FIRST, team_id ASC
       LIMIT $3`,
      [input.providerKeys, input.checkedBefore, input.limit],
    );
    return result.rows.map((row) => ({
      ...identityOf(rehydrate(row)),
      revision: Number(row.crest_revision),
    }));
  }

  /**
   * Compare-and-set on the revision and club identity read before asking the provider: an
   * answer for an earlier save, a club the team no longer has, or older than the last recorded
   * lookup, changes nothing. Only an answer clears the pending lookup.
   */
  async recordCrestCheck(
    input: Parameters<ExternalClubCrestRepository["recordCrestCheck"]>[0],
  ): Promise<boolean> {
    const answered = input.answer.kind === "answered";
    const result = await getPgExecutor(this.pool).query(
      `UPDATE team_external_club_connections
       SET crest_asset_id = CASE WHEN $6::boolean THEN $7::text ELSE crest_asset_id END,
           crest_pending = crest_pending AND NOT $6::boolean,
           crest_checked_at = $8
       WHERE team_id = $1
         AND crest_revision = $9
         AND provider_key = $2
         AND external_club_id = $3
         AND game_edition = $4
         AND platform = $5
         AND (crest_checked_at IS NULL OR crest_checked_at <= $8)`,
      [
        input.club.teamId,
        input.club.providerKey,
        input.club.externalClubId,
        input.club.gameEdition,
        input.club.platform,
        answered,
        input.answer.kind === "answered" ? input.answer.crestAssetId : null,
        input.checkedAt,
        input.club.revision,
      ],
    );
    return (result.rowCount ?? 0) > 0;
  }
}

export class RepositoryExternalClubTeamReader implements ExternalClubTeamReaderPort {
  constructor(
    private readonly teams: Pick<TeamRepository, "listByOrganization">,
    private readonly connections: Pick<ExternalClubConnectionRepository, "findByTeam">,
  ) {}

  async listTeamIdsByClub(
    input: Parameters<ExternalClubTeamReaderPort["listTeamIdsByClub"]>[0],
  ): Promise<ReadonlyMap<string, readonly TeamId[]>> {
    if (!this.teams.listByOrganization) {
      throw new Panic("Provider sync discovery requires organization-scoped Teams reads");
    }
    const teams = await this.teams.listByOrganization(input.organizationId);
    const connected = await Promise.all(teams.map(({ id }) => this.connections.findByTeam(id)));
    return groupByClub(
      connected
        .filter((connection) => connection !== null)
        .filter((connection) => connectionMatches(connection, input))
        .sort((left, right) => left.teamId.localeCompare(right.teamId)),
    );
  }
}

export class PostgresExternalClubTeamReader implements ExternalClubTeamReaderPort {
  constructor(private readonly pool: Pool) {}

  async listTeamIdsByClub(
    input: Parameters<ExternalClubTeamReaderPort["listTeamIdsByClub"]>[0],
  ): Promise<ReadonlyMap<string, readonly TeamId[]>> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT connection.external_club_id, connection.team_id
       FROM team_external_club_connections AS connection
       INNER JOIN teams AS team ON team.id = connection.team_id
       WHERE team.organization_id = $1
         AND connection.provider_key = $2
         AND connection.external_club_id = ANY($3::text[])
         AND connection.game_edition = $4
         AND connection.platform = $5
       ORDER BY connection.team_id ASC`,
      [
        input.organizationId,
        input.providerKey,
        input.externalClubIds,
        input.gameEdition,
        input.platform,
      ],
    );
    return groupByClub(
      result.rows.map((row) => ({
        externalClubId: String(row.external_club_id),
        teamId: asTeamId(row.team_id),
      })),
    );
  }
}

function groupByClub(
  connections: readonly Pick<ExternalClubConnection, "externalClubId" | "teamId">[],
): ReadonlyMap<string, readonly TeamId[]> {
  const byClub = new Map<string, TeamId[]>();
  for (const { externalClubId, teamId } of connections) {
    const teamIds = byClub.get(externalClubId);
    if (teamIds) teamIds.push(teamId);
    else byClub.set(externalClubId, [teamId]);
  }
  return byClub;
}

function connectionMatches(
  connection: ExternalClubConnection,
  input: Parameters<ExternalClubTeamReaderPort["listTeamIdsByClub"]>[0],
): boolean {
  return (
    connection.providerKey === input.providerKey &&
    input.externalClubIds.includes(connection.externalClubId) &&
    connection.gameEdition === input.gameEdition &&
    connection.platform === input.platform
  );
}

function identityOf(connection: ExternalClubConnection): ExternalClubIdentity {
  return {
    teamId: connection.teamId,
    providerKey: connection.providerKey,
    externalClubId: connection.externalClubId,
    gameEdition: connection.gameEdition,
    platform: connection.platform,
  };
}

function rehydrate(row: {
  team_id: string;
  provider_key: string;
  external_club_id: string;
  external_club_name: string;
  game_edition: string;
  platform: string;
  crest_asset_id: string | null;
}): ExternalClubConnection {
  return {
    teamId: asTeamId(row.team_id),
    providerKey: gameDataProviderKeyQuerySchema.parse(row.provider_key),
    externalClubId: row.external_club_id,
    externalClubName: row.external_club_name,
    gameEdition: row.game_edition,
    platform: row.platform,
    crestAssetId: row.crest_asset_id,
  };
}
