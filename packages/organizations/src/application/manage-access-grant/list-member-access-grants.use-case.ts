import {
  compareByTime,
  err,
  ok,
  type ActorId,
  type AuthorizationPort,
  type OrganizationId,
  type Result,
} from "@futrob/shared-kernel";
import type { AccessGrant } from "../../domain/entities/access-grant.ts";
import {
  AuthorizationForbidden,
  OrganizationMembershipNotFound,
  type ManageAccessGrantError,
} from "../../domain/errors/authorization.errors.ts";
import type { AccessGrantRepository } from "../../domain/ports/access-grant.repository.ts";
import type { MembershipRepository } from "../../domain/ports/membership.repository.ts";
import { ORGANIZATION_PERMISSION } from "../../domain/policies/organization-permissions.ts";

/** Every grant one member holds in the organization, at organization, competition, team or encounter scope. */
export class ListMemberAccessGrantsUseCase {
  constructor(
    private readonly deps: {
      readonly authorization: AuthorizationPort;
      readonly grants: Pick<AccessGrantRepository, "listForOrganizationActors">;
      readonly memberships: Pick<MembershipRepository, "findByOrgAndActor">;
    },
  ) {}

  async execute(input: {
    readonly actorId: ActorId;
    readonly organizationId: OrganizationId;
    readonly targetActorId: ActorId;
  }): Promise<Result<readonly AccessGrant[], ManageAccessGrantError>> {
    const decision = await this.deps.authorization.decide({
      actorId: input.actorId,
      permission: ORGANIZATION_PERMISSION.grantsManage,
      scope: { organizationId: input.organizationId },
    });
    if (!decision.allowed) {
      return err(
        new AuthorizationForbidden({
          code: "authorization.forbidden",
          message: "Cannot list grants in this organization",
          permission: ORGANIZATION_PERMISSION.grantsManage,
        }),
      );
    }
    if (
      !(await this.deps.memberships.findByOrgAndActor(input.organizationId, input.targetActorId))
    ) {
      return err(
        new OrganizationMembershipNotFound({
          code: "authorization.membership_not_found",
          message: "The member is not part of this organization",
        }),
      );
    }
    const grants = await this.deps.grants.listForOrganizationActors(input.organizationId, [
      input.targetActorId,
    ]);
    return ok(
      grants
        .filter((grant) => grant.organizationId === input.organizationId)
        .sort(compareByTime((grant) => grant.createdAt)),
    );
  }
}
