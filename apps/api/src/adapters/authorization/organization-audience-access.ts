import type { CompetitionMembershipRepository, CompetitionRepository } from "@futrob/competitions";
import type {
  AccessGrant,
  AccessGrantRepository,
  OrganizationMembership,
  OrganizationRepository,
  PlatformRoleRepository,
} from "@futrob/organizations";
import type { ActorId, CompetitionId, OrganizationId, Permission } from "@futrob/shared-kernel";
import type { OrganizationRosterActorReader } from "@futrob/teams";
import { resolvePermission, type Layer } from "./contextual-resolution.ts";
import {
  assignmentKey,
  competitionLayer,
  indexAssignments,
  organizationLayer,
  platformLayer,
} from "./organization-member-access.ts";

/** An organization, or one of its competitions, whose members are decided together. */
export interface OrganizationAudienceScope {
  readonly organizationId: OrganizationId;
  readonly competitionId?: CompetitionId | null;
}

/**
 * Decides every member as `ContextualAuthorizationAdapter.decide` would decide each one
 * (platform, organization and competition layers, grants and denies included), from six
 * reads for the whole audience instead of several per member (#403).
 */
export class OrganizationAudienceAccessAdapter {
  constructor(
    private readonly deps: {
      readonly organizations: Pick<OrganizationRepository, "getById">;
      readonly competitions: Pick<CompetitionRepository, "findById">;
      readonly competitionMemberships: Pick<
        CompetitionMembershipRepository,
        "listForOrganizationActors"
      >;
      readonly rosters: OrganizationRosterActorReader;
      readonly grants: Pick<AccessGrantRepository, "listForOrganizationActors">;
      readonly platformRoles: Pick<PlatformRoleRepository, "listSuperusersAmong">;
    },
  ) {}

  async allowedMembers(input: {
    readonly members: readonly OrganizationMembership[];
    readonly permission: Permission;
    readonly scope: OrganizationAudienceScope;
  }): Promise<readonly ActorId[]> {
    const { organizationId } = input.scope;
    const competitionId = input.scope.competitionId ?? null;
    const members = input.members.filter((member) => member.organizationId === organizationId);
    if (members.length === 0) return [];
    const actorIds = [...new Set(members.map((member) => member.actorId))];
    const [organization, competition, competitionMemberships, rosters, grants, superusers] =
      await Promise.all([
        this.deps.organizations.getById(organizationId),
        competitionId && this.deps.competitions.findById(organizationId, competitionId),
        competitionId
          ? this.deps.competitionMemberships.listForOrganizationActors(organizationId, actorIds)
          : [],
        competitionId
          ? this.deps.rosters.listByOrganizationActors({ organizationId, actorIds })
          : [],
        this.deps.grants.listForOrganizationActors(organizationId, actorIds),
        this.deps.platformRoles.listSuperusersAmong(actorIds),
      ]);
    // An unknown organization or competition is `scope-not-found` for everyone.
    if (!organization || (competitionId && !competition)) return [];

    const superuserIds = new Set(superusers.map((assignment) => assignment.actorId));
    const membershipsByActor = indexAssignments(competitionMemberships);
    const rostersByActor = indexAssignments(rosters);
    const grantsByActor = new Map<ActorId, AccessGrant[]>();
    for (const grant of grants) {
      const current = grantsByActor.get(grant.actorId) ?? [];
      current.push(grant);
      grantsByActor.set(grant.actorId, current);
    }

    return members
      .filter((member) => {
        const layers: Layer[] = [
          platformLayer(superuserIds.has(member.actorId)),
          organizationLayer(organizationId, member),
        ];
        if (competitionId) {
          const key = assignmentKey(member.actorId, competitionId);
          const membership = membershipsByActor.get(key) ?? null;
          layers.push(
            competitionLayer(
              competitionId,
              membership,
              membership ? null : (rostersByActor.get(key) ?? null),
            ),
          );
        }
        return resolvePermission(input.permission, layers, grantsByActor.get(member.actorId) ?? [])
          .allowed;
      })
      .map((member) => member.actorId);
  }
}
