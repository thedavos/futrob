import { gameDataProviderKeyQuerySchema } from "@futrob/api-contracts";
import { asTeamId, Panic, type TeamId } from "@futrob/shared-kernel";
import {
  isSameExternalClub,
  type ExternalClubConnection,
  type ExternalClubConnectionDraft,
  type ExternalClubConnectionRepository,
  type ExternalClubCrestRepository,
  type ExternalClubIdentity,
  type ExternalClubTeamReaderPort,
  type TeamRepository,
} from "@futrob/teams";
import type { Pool } from "pg";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";

export class InMemoryExternalClubConnectionRepository
  implements ExternalClubConnectionRepository, ExternalClubCrestRepository
{
  readonly rows = new Map<TeamId, ExternalClubConnection>();
  private readonly crestCheckedAt = new Map<TeamId, Date>();

  async findByTeam(teamId: TeamId): Promise<ExternalClubConnection | null> {
    return this.rows.get(teamId) ?? null;
  }

  async upsert(draft: ExternalClubConnectionDraft): Promise<ExternalClubConnection> {
    const previous = this.rows.get(draft.teamId);
    const sameClub = previous !== undefined && isSameExternalClub(previous, draft);
    this.crestCheckedAt.delete(draft.teamId);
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
  ): Promise<readonly ExternalClubIdentity[]> {
    const checkedAt = (teamId: TeamId) => this.crestCheckedAt.get(teamId)?.getTime() ?? -Infinity;
    return [...this.rows.values()]
      .filter(
        (row) =>
          input.providerKeys.includes(row.providerKey) &&
          (!this.crestCheckedAt.has(row.teamId) ||
            (row.crestAssetId === null && checkedAt(row.teamId) < input.checkedBefore.getTime())),
      )
      .sort(
        (left, right) =>
          checkedAt(left.teamId) - checkedAt(right.teamId) ||
          left.teamId.localeCompare(right.teamId),
      )
      .slice(0, input.limit)
      .map(identityOf);
  }

  async recordCrestCheck(
    input: Parameters<ExternalClubCrestRepository["recordCrestCheck"]>[0],
  ): Promise<boolean> {
    const current = this.rows.get(input.club.teamId);
    const lastCheck = this.crestCheckedAt.get(input.club.teamId);
    if (!current || !isSameExternalClub(current, input.club)) return false;
    if (lastCheck && lastCheck > input.checkedAt) return false;
    this.crestCheckedAt.set(current.teamId, input.checkedAt);
    if (input.answer.kind === "answered") {
      this.rows.set(current.teamId, { ...current, crestAssetId: input.answer.crestAssetId });
    }
    return true;
  }
}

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

  /**
   * The crest survives only while the identity of the club is unchanged; every save clears the
   * last lookup, so the batch checks the crest again without hiding the verified one meanwhile.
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
         crest_checked_at = NULL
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
  ): Promise<readonly ExternalClubIdentity[]> {
    if (input.providerKeys.length === 0 || input.limit <= 0) return [];
    const result = await getPgExecutor(this.pool).query(
      `SELECT ${CONNECTION_COLUMNS}
       FROM team_external_club_connections
       WHERE provider_key = ANY($1::text[])
         AND (crest_checked_at IS NULL OR (crest_asset_id IS NULL AND crest_checked_at < $2))
       ORDER BY crest_checked_at ASC NULLS FIRST, team_id ASC
       LIMIT $3`,
      [input.providerKeys, input.checkedBefore, input.limit],
    );
    return result.rows.map((row) => identityOf(rehydrate(row)));
  }

  /**
   * Compare-and-set on the club identity read before asking the provider: an answer for a club
   * the team no longer has, or older than the last recorded lookup, changes nothing.
   */
  async recordCrestCheck(
    input: Parameters<ExternalClubCrestRepository["recordCrestCheck"]>[0],
  ): Promise<boolean> {
    const answered = input.answer.kind === "answered";
    const result = await getPgExecutor(this.pool).query(
      `UPDATE team_external_club_connections
       SET crest_asset_id = CASE WHEN $6::boolean THEN $7::text ELSE crest_asset_id END,
           crest_checked_at = $8
       WHERE team_id = $1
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

  async listTeamIds(
    input: Parameters<ExternalClubTeamReaderPort["listTeamIds"]>[0],
  ): Promise<readonly TeamId[]> {
    if (!this.teams.listByOrganization) {
      throw new Panic("Provider sync discovery requires organization-scoped Teams reads");
    }
    const teams = await this.teams.listByOrganization(input.organizationId);
    const connected = await Promise.all(
      teams.map(async (team) => ({
        team,
        connection: await this.connections.findByTeam(team.id),
      })),
    );
    return connected
      .filter(({ connection }) => connectionMatches(connection, input))
      .map(({ team }) => team.id)
      .sort((left, right) => left.localeCompare(right));
  }
}

export class PostgresExternalClubTeamReader implements ExternalClubTeamReaderPort {
  constructor(private readonly pool: Pool) {}

  async listTeamIds(
    input: Parameters<ExternalClubTeamReaderPort["listTeamIds"]>[0],
  ): Promise<readonly TeamId[]> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT connection.team_id
       FROM team_external_club_connections AS connection
       INNER JOIN teams AS team ON team.id = connection.team_id
       WHERE team.organization_id = $1
         AND connection.provider_key = $2
         AND connection.external_club_id = $3
         AND connection.game_edition = $4
         AND connection.platform = $5
       ORDER BY connection.team_id ASC`,
      [
        input.organizationId,
        input.providerKey,
        input.externalClubId,
        input.gameEdition,
        input.platform,
      ],
    );
    return result.rows.map((row) => asTeamId(row.team_id));
  }
}

function connectionMatches(
  connection: ExternalClubConnection | null,
  input: Parameters<ExternalClubTeamReaderPort["listTeamIds"]>[0],
): boolean {
  return (
    connection?.providerKey === input.providerKey &&
    connection.externalClubId === input.externalClubId &&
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
