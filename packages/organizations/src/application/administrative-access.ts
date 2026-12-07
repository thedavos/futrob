import type { ActorId, AuthorizationPort, OrganizationId, Permission } from "@futrob/shared-kernel";
import type { MembershipRepository } from "../domain/ports/membership.repository.ts";
import { ORGANIZATION_PERMISSION } from "../domain/policies/organization-permissions.ts";

/** Together they let someone repair any role or grant in the organization. */
export const ADMINISTRATIVE_PERMISSIONS: readonly Permission[] = [
  ORGANIZATION_PERMISSION.rolesManage,
  ORGANIZATION_PERMISSION.grantsManage,
];

interface AdministrativeAccessDependencies {
  readonly authorization: AuthorizationPort;
  readonly memberships: Pick<MembershipRepository, "listActorIdsByRole">;
}

/**
 * The organizers whose locks a change to administrative access takes. A deny and a
 * demotion both lock all of them, so two changes cannot each leave the other last.
 */
export function organizersOf(
  deps: AdministrativeAccessDependencies,
  organizationId: OrganizationId,
): Promise<readonly ActorId[]> {
  return deps.memberships.listActorIdsByRole(organizationId, "organizer");
}

/** True when an organizer other than `losing` keeps every administrative permission. */
export async function anotherAdministratorRemains(
  deps: AdministrativeAccessDependencies,
  organizationId: OrganizationId,
  losing: ActorId,
): Promise<boolean> {
  for (const organizer of await organizersOf(deps, organizationId)) {
    if (organizer === losing) continue;
    if (await holdsAdministrativeAccess(deps, organizationId, organizer)) return true;
  }
  return false;
}

async function holdsAdministrativeAccess(
  deps: AdministrativeAccessDependencies,
  organizationId: OrganizationId,
  actorId: ActorId,
): Promise<boolean> {
  for (const permission of ADMINISTRATIVE_PERMISSIONS) {
    const decision = await deps.authorization.decide({
      actorId,
      permission,
      scope: { organizationId },
    });
    if (!decision.allowed) return false;
  }
  return true;
}
