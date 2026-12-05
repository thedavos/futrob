import type { OrgMembershipRole } from "../value-objects/organization-membership-role.ts";
import type { ActorId, OrganizationId } from "@futrob/shared-kernel";
import type { OrganizationMembership } from "../entities/organization-membership.ts";
import type { MembershipSummary } from "../value-objects/post-auth-destination.ts";

export interface MembershipRepository {
  add(membership: OrganizationMembership): Promise<void>;
  findByActor(actorId: ActorId): Promise<MembershipSummary[]>;
  findByOrgAndActor(
    organizationId: OrganizationId,
    actorId: ActorId,
  ): Promise<OrganizationMembership | null>;
  listByOrganization(
    organizationId: OrganizationId,
    limit: number,
  ): Promise<readonly OrganizationMembership[]>;
  updateRole(membership: OrganizationMembership): Promise<OrganizationMembership>;
  updateRoleProtectingLastOrganizer(
    membership: OrganizationMembership,
  ): Promise<OrganizationMembership | null>;
  listActorIdsByRole(
    organizationId: OrganizationId,
    role: OrgMembershipRole,
  ): Promise<readonly ActorId[]>;
}
