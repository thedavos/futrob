import { createHash } from "node:crypto";
import type { CompetitionEntryRepository, CompetitionRepository } from "@futrob/competitions";
import { buildEaClubCrestUrl } from "@futrob/ea-clubs";
import type { OrganizationRepository } from "@futrob/organizations";
import {
  asPublicCompetitionKey,
  type PublicCompetitionScope,
  type PublicOrganizationCompetitionSource,
  type PublicOrganizationReaderPort,
  type PublicOrganizationSource,
  type PublicPlayerDirectoryPort,
  type PublicTeamDirectoryPort,
  type PublicTeamIdentity,
  type PublicTeamProfileSource,
} from "@futrob/public-portal";
import type { FixturePlanRepository } from "@futrob/scheduling";
import type { CompetitionId, OrganizationId, TeamId } from "@futrob/shared-kernel";
import type {
  CompetitionRosterMembership,
  CompetitionRosterMembershipRepository,
  ExternalClubConnection,
  ExternalClubConnectionRepository,
  PlayerGameAccountRepository,
  TeamRepository,
} from "@futrob/teams";

/**
 * Public reference of a team in one competition: opaque, stable, different in every
 * competition, and not reversible to the team id without already knowing it. It needs no
 * secret or storage because it only names teams the portal already shows.
 */
export function publicTeamRef(competitionId: CompetitionId, teamId: TeamId): string {
  return createHash("sha256").update(`${competitionId}:${teamId}`).digest("base64url").slice(0, 16);
}

export class TeamsPublicTeamDirectory implements PublicTeamDirectoryPort {
  constructor(
    private readonly deps: {
      readonly teams: Pick<TeamRepository, "findByIds">;
      readonly entries: Pick<
        CompetitionEntryRepository,
        "listApprovedTeamIdsByCompetition" | "listByCompetition"
      >;
      readonly fixturePlans: Pick<FixturePlanRepository, "listActiveTeamIds">;
      /** Read only for the stored provider crest; nothing a member declared. */
      readonly connections: Pick<ExternalClubConnectionRepository, "findByTeam" | "findByTeams">;
    },
  ) {}

  async listParticipants(scope: PublicCompetitionScope): Promise<readonly PublicTeamIdentity[]> {
    const identities = await this.identitiesOf(scope, await this.approvedTeamIds(scope));
    return [...identities.values()];
  }

  async identitiesOf(
    scope: PublicCompetitionScope,
    teamIds: readonly TeamId[],
    options?: { readonly crests: boolean },
  ): Promise<ReadonlyMap<TeamId, PublicTeamIdentity>> {
    const unique = [...new Set(teamIds)];
    if (unique.length === 0) return new Map();
    const teams = await this.deps.teams.findByIds(scope.organizationId, unique);
    const byId = new Map(teams.map((team) => [team.id, team]));
    const identities = new Map<TeamId, PublicTeamIdentity>();
    for (const id of unique) {
      const team = byId.get(id);
      if (team)
        identities.set(id, { name: team.name, ref: publicTeamRef(scope.competitionId, id) });
    }
    if (options?.crests && identities.size) {
      const connections = await this.deps.connections.findByTeams(scope.organizationId, [
        ...identities.keys(),
      ]);
      for (const [id, identity] of identities) {
        identities.set(id, {
          ...identity,
          crestUrl: verifiedCrestUrl(connections.get(id) ?? null),
        });
      }
    }
    return identities;
  }

  async findByRef(
    scope: PublicCompetitionScope,
    ref: string,
  ): Promise<PublicTeamProfileSource | null> {
    const [approved, fixtureTeams] = await Promise.all([
      this.approvedTeamIds(scope),
      this.deps.fixturePlans.listActiveTeamIds(scope.organizationId, scope.competitionId),
    ]);
    const teamId = [...approved, ...fixtureTeams].find(
      (candidate) => publicTeamRef(scope.competitionId, candidate) === ref,
    );
    if (!teamId) return null;
    const [identities, connection] = await Promise.all([
      this.identitiesOf(scope, [teamId]),
      this.deps.connections.findByTeam(teamId),
    ]);
    const identity = identities.get(teamId);
    return identity ? { teamId, ...identity, crestUrl: verifiedCrestUrl(connection) } : null;
  }

  private async approvedTeamIds(scope: PublicCompetitionScope): Promise<readonly TeamId[]> {
    if (this.deps.entries.listApprovedTeamIdsByCompetition) {
      return this.deps.entries.listApprovedTeamIdsByCompetition(
        scope.organizationId,
        scope.competitionId,
      );
    }
    const entries =
      (await this.deps.entries.listByCompetition?.(scope.organizationId, scope.competitionId)) ??
      [];
    return entries.filter((entry) => entry.status === "approved").map((entry) => entry.teamId);
  }
}

/**
 * The crest the server stored from EA `/clubs/info` for the connected club (ADR-0024). A crest
 * URL a player sent with `player_external_club_associations` is never read here.
 */
function verifiedCrestUrl(connection: ExternalClubConnection | null): string | null {
  if (connection?.providerKey !== "ea-clubs") return null;
  return buildEaClubCrestUrl(connection.gameEdition, connection.crestAssetId);
}

/** A player's public name is the game account declared on their roster in this competition. */
export class RosterPublicPlayerDirectory implements PublicPlayerDirectoryPort {
  constructor(
    private readonly rosters: Pick<
      CompetitionRosterMembershipRepository,
      "listByCompetitionAndPlayers" | "listByTeam"
    >,
    private readonly accounts: Pick<PlayerGameAccountRepository, "findByIds">,
  ) {}

  async namesOf(
    scope: PublicCompetitionScope,
    players: readonly { readonly playerProfileId: string; readonly teamId: TeamId | null }[],
  ): Promise<ReadonlyMap<string, string>> {
    if (players.length === 0) return new Map();
    const playerProfileIds = [...new Set(players.map((player) => player.playerProfileId))];
    const memberships = await this.rosters.listByCompetitionAndPlayers(
      scope.organizationId,
      scope.competitionId,
      playerProfileIds,
    );
    const byPlayer = new Map<string, CompetitionRosterMembership>();
    const byTeamPlayer = new Map<string, CompetitionRosterMembership>();
    for (const membership of memberships) {
      if (membership.organizationId !== scope.organizationId) continue;
      if (!byPlayer.has(membership.playerProfileId)) {
        byPlayer.set(membership.playerProfileId, membership);
      }
      byTeamPlayer.set(`${membership.teamId}:${membership.playerProfileId}`, membership);
    }

    const matched: { readonly playerProfileId: string; readonly gameAccountId: string }[] = [];
    for (const { playerProfileId, teamId } of players) {
      const membership = teamId
        ? byTeamPlayer.get(`${teamId}:${playerProfileId}`)
        : byPlayer.get(playerProfileId);
      if (membership?.gameAccountId) {
        matched.push({ playerProfileId, gameAccountId: membership.gameAccountId });
      }
    }
    if (matched.length === 0) return new Map();

    const accountIds = [...new Set(matched.map((item) => item.gameAccountId))];
    const accounts = await this.accounts.findByIds(accountIds);
    const identifierByAccountId = new Map(
      accounts.map((account) => [account.id, account.identifier]),
    );
    const names = new Map<string, string>();
    for (const { playerProfileId, gameAccountId } of matched) {
      const identifier = identifierByAccountId.get(gameAccountId);
      if (identifier !== undefined) names.set(playerProfileId, identifier);
    }
    return names;
  }

  async rosterNamesOf(scope: PublicCompetitionScope, teamId: TeamId): Promise<readonly string[]> {
    const roster = await this.rosters.listByTeam(scope.organizationId, scope.competitionId, teamId);
    const accountIds = [
      ...new Set(
        roster.flatMap((membership) =>
          membership.gameAccountId ? [membership.gameAccountId] : [],
        ),
      ),
    ];
    if (accountIds.length === 0) return [];
    const accounts = await this.accounts.findByIds(accountIds);
    const identifierByAccountId = new Map(
      accounts.map((account) => [account.id, account.identifier]),
    );
    return roster.flatMap((membership) => {
      if (!membership.gameAccountId) return [];
      const identifier = identifierByAccountId.get(membership.gameAccountId);
      return identifier !== undefined ? [identifier] : [];
    });
  }
}

/** An organization and its competitions, by slug; the use case decides what is public. */
export class OrganizationsPublicOrganizationReader implements PublicOrganizationReaderPort {
  constructor(
    private readonly organizations: Pick<OrganizationRepository, "getBySlug" | "getById">,
    private readonly competitions: Pick<CompetitionRepository, "listByOrganization">,
  ) {}

  async findBySlug(slug: string): Promise<PublicOrganizationSource | null> {
    const organization = await this.organizations.getBySlug(slug);
    if (!organization) return null;
    return {
      organizationId: organization.id,
      slug: organization.slug,
      name: organization.name,
      logoKey: organization.logo.kind === "upload" ? organization.logo.key : null,
    };
  }

  async listCompetitions(
    organizationId: OrganizationId,
  ): Promise<readonly PublicOrganizationCompetitionSource[]> {
    const [organization, competitions] = await Promise.all([
      this.organizations.getById(organizationId),
      this.competitions.listByOrganization(organizationId),
    ]);
    if (!organization) return [];
    return competitions.map((competition) => ({
      key: asPublicCompetitionKey(organization.slug, competition.id),
      name: competition.name,
      status: competition.status,
      format: competition.format,
      startsOn: competition.schedule.startsOn,
      endsOn: competition.schedule.endsOn,
      cover: competition.cover,
      exploreListing: competition.exploreListing,
      updatedAt: competition.updatedAt,
    }));
  }
}
