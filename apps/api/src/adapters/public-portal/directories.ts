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
} from "@futrob/public-portal";
import type { FixturePlan, FixturePlanRepository } from "@futrob/scheduling";
import type { CompetitionId, OrganizationId, TeamId } from "@futrob/shared-kernel";
import type {
  CompetitionRosterMembershipRepository,
  ExternalClubConnectionRepository,
  PlayerExternalClubAssociationRepository,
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
      readonly teams: Pick<TeamRepository, "findById">;
      readonly entries: Pick<CompetitionEntryRepository, "listByCompetition">;
      readonly fixturePlans: Pick<FixturePlanRepository, "listActive">;
      readonly connections: Pick<ExternalClubConnectionRepository, "findByTeam">;
      readonly rosters: Pick<CompetitionRosterMembershipRepository, "listByTeam">;
      readonly associations: Pick<PlayerExternalClubAssociationRepository, "listByPlayerProfile">;
    },
  ) {}

  async listParticipants(scope: PublicCompetitionScope): Promise<readonly PublicTeamIdentity[]> {
    const identities = await this.identitiesOf(scope, await this.approvedTeamIds(scope));
    return [...identities.values()];
  }

  async identitiesOf(
    scope: PublicCompetitionScope,
    teamIds: readonly TeamId[],
  ): Promise<ReadonlyMap<TeamId, PublicTeamIdentity>> {
    const unique = [...new Set(teamIds)];
    const teams = await Promise.all(
      unique.map((teamId) => this.deps.teams.findById(scope.organizationId, teamId)),
    );
    return new Map(
      teams.flatMap((team): [TeamId, PublicTeamIdentity][] =>
        team
          ? [[team.id, { name: team.name, ref: publicTeamRef(scope.competitionId, team.id) }]]
          : [],
      ),
    );
  }

  async findByRef(
    scope: PublicCompetitionScope,
    ref: string,
  ): Promise<(PublicTeamIdentity & { readonly teamId: TeamId }) | null> {
    const [approved, plans] = await Promise.all([
      this.approvedTeamIds(scope),
      this.deps.fixturePlans.listActive(scope.organizationId, scope.competitionId),
    ]);
    const teamId = [...approved, ...plans.flatMap(fixtureTeamIds)].find(
      (candidate) => publicTeamRef(scope.competitionId, candidate) === ref,
    );
    if (!teamId) return null;
    const identity = (await this.identitiesOf(scope, [teamId])).get(teamId);
    return identity ? { teamId, ...identity } : null;
  }

  /**
   * The crest of the team's connected club, as captured when one of its roster players linked
   * that club. The player sent that URL, so it is published only when it is exactly the EA crest
   * CDN address the server builds for the club's edition; anything else would make every visitor
   * load an image from a host a roster member chose. Null without a connection or such a crest.
   */
  async crestUrlOf(scope: PublicCompetitionScope, teamId: TeamId): Promise<string | null> {
    const connection = await this.deps.connections.findByTeam(teamId);
    if (!connection) return null;
    const roster = await this.deps.rosters.listByTeam(
      scope.organizationId,
      scope.competitionId,
      teamId,
    );
    for (const member of roster) {
      const associations = await this.deps.associations.listByPlayerProfile(member.playerProfileId);
      const crest = associations.find(
        (association) =>
          association.providerKey === connection.providerKey &&
          association.externalClubId === connection.externalClubId &&
          isEaCrestOfEdition(association.imageUrl, connection.gameEdition),
      )?.imageUrl;
      if (crest) return crest;
    }
    return null;
  }

  private async approvedTeamIds(scope: PublicCompetitionScope): Promise<TeamId[]> {
    const entries =
      (await this.deps.entries.listByCompetition?.(scope.organizationId, scope.competitionId)) ??
      [];
    return entries.filter((entry) => entry.status === "approved").map((entry) => entry.teamId);
  }
}

const EA_CREST_ASSET = /\/fcweb\/crests\/256x256\/l([A-Za-z0-9]+)\.png$/;

function isEaCrestOfEdition(imageUrl: string | null, gameEdition: string): boolean {
  const assetId = imageUrl?.match(EA_CREST_ASSET)?.[1];
  return assetId !== undefined && buildEaClubCrestUrl(gameEdition, assetId) === imageUrl;
}

function fixtureTeamIds(plan: FixturePlan): TeamId[] {
  return plan.stages
    .flatMap((stage) => stage.rounds)
    .flatMap((round) => round.encounters)
    .flatMap((encounter) => [encounter.home, encounter.away])
    .flatMap((slot) => (slot.kind === "team" ? [slot.teamId] : []));
}

/** A player's public name is the game account declared on their roster in this competition. */
export class RosterPublicPlayerDirectory implements PublicPlayerDirectoryPort {
  constructor(
    private readonly rosters: Pick<
      CompetitionRosterMembershipRepository,
      "findByTeamPlayerCompetition" | "findByPlayerAndCompetition" | "listByTeam"
    >,
    private readonly accounts: Pick<PlayerGameAccountRepository, "findById">,
  ) {}

  async namesOf(
    scope: PublicCompetitionScope,
    players: readonly { readonly playerProfileId: string; readonly teamId: TeamId | null }[],
  ): Promise<ReadonlyMap<string, string>> {
    const named = await Promise.all(
      players.map(async ({ playerProfileId, teamId }): Promise<[string, string][]> => {
        const membership = teamId
          ? await this.rosters.findByTeamPlayerCompetition(
              teamId,
              playerProfileId,
              scope.competitionId,
            )
          : await this.rosters.findByPlayerAndCompetition(playerProfileId, scope.competitionId);
        if (!membership?.gameAccountId || membership.organizationId !== scope.organizationId) {
          return [];
        }
        const account = await this.accounts.findById(membership.gameAccountId);
        return account ? [[playerProfileId, account.identifier]] : [];
      }),
    );
    return new Map(named.flat());
  }

  async rosterNamesOf(scope: PublicCompetitionScope, teamId: TeamId): Promise<readonly string[]> {
    const roster = await this.rosters.listByTeam(scope.organizationId, scope.competitionId, teamId);
    const names = await Promise.all(
      roster.map(async (membership) => {
        if (!membership.gameAccountId) return [];
        const account = await this.accounts.findById(membership.gameAccountId);
        return account ? [account.identifier] : [];
      }),
    );
    return names.flat();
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
