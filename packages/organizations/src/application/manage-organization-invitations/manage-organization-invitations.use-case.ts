import {
  err,
  ok,
  Panic,
  type ActorId,
  type AuthorizationPort,
  type ClockPort,
  type OrganizationId,
  type Result,
} from "@futrob/shared-kernel";
import {
  INVITATION_STATUS,
  invitationStatusAt,
  type InvitationListPosition,
  type InvitationStatus,
  type OrganizationInvitation,
} from "../../domain/entities/organization-invitation.ts";
import type {
  AuthorizationForbidden,
  AuthorizationScopeNotFound,
} from "../../domain/errors/authorization.errors.ts";
import {
  InvitationAlreadyDecided,
  InvitationNotFound,
} from "../../domain/errors/invitation.errors.ts";
import { ORGANIZATION_PERMISSION } from "../../domain/policies/organization-permissions.ts";
import type { InvitationRepository } from "../../domain/ports/invitation.repository.ts";
import { RequirePermissionUseCase } from "../require-permission/require-permission.use-case.ts";

export const ORGANIZATION_INVITATION_LIST_LIMIT = 100;

type ManageInvitationsDeps = {
  readonly authorization: AuthorizationPort;
  readonly invitations: InvitationRepository;
  readonly clock: ClockPort;
};

type PermissionError = AuthorizationForbidden | AuthorizationScopeNotFound;

export interface ListOrganizationInvitationsInput {
  readonly actorId: ActorId;
  readonly organizationId: OrganizationId;
  readonly status: InvitationStatus;
  /** Continue after this invitation; omit for the first page. */
  readonly after?: InvitationListPosition;
}

export interface ListOrganizationInvitationsResult {
  /** `status` is the derived status at read time (see `invitationStatusAt`). */
  readonly invitations: readonly OrganizationInvitation[];
  /** Position to pass as `after` for the next page, or `null` on the last page. */
  readonly next: InvitationListPosition | null;
}

export class ListOrganizationInvitationsUseCase {
  private readonly permissions: RequirePermissionUseCase;

  constructor(private readonly deps: ManageInvitationsDeps) {
    this.permissions = new RequirePermissionUseCase(deps.authorization);
  }

  async execute(
    input: ListOrganizationInvitationsInput,
  ): Promise<Result<ListOrganizationInvitationsResult, PermissionError>> {
    const permission = await this.permissions.execute({
      actorId: input.actorId,
      permission: ORGANIZATION_PERMISSION.invitationsManage,
      scope: { organizationId: input.organizationId },
    });
    if (!permission.isOk()) return permission;

    const now = this.deps.clock.now();
    const rows = await this.deps.invitations.listByOrganization({
      organizationId: input.organizationId,
      status: input.status,
      now,
      limit: ORGANIZATION_INVITATION_LIST_LIMIT + 1,
      after: input.after,
    });
    const page = rows.slice(0, ORGANIZATION_INVITATION_LIST_LIMIT);
    const last = page.at(-1);
    return ok({
      invitations: page.map((row) => ({ ...row, status: invitationStatusAt(row, now) })),
      next:
        rows.length > ORGANIZATION_INVITATION_LIST_LIMIT && last
          ? { createdAt: last.createdAt, id: last.id }
          : null,
    });
  }
}

export interface RevokeOrganizationInvitationInput {
  readonly actorId: ActorId;
  readonly organizationId: OrganizationId;
  readonly invitationId: string;
}

export type RevokeOrganizationInvitationError =
  | PermissionError
  | InvitationNotFound
  | InvitationAlreadyDecided;

/** Idempotent: revoking an already revoked invitation succeeds. */
export class RevokeOrganizationInvitationUseCase {
  private readonly permissions: RequirePermissionUseCase;

  constructor(private readonly deps: ManageInvitationsDeps) {
    this.permissions = new RequirePermissionUseCase(deps.authorization);
  }

  async execute(
    input: RevokeOrganizationInvitationInput,
  ): Promise<Result<void, RevokeOrganizationInvitationError>> {
    const permission = await this.permissions.execute({
      actorId: input.actorId,
      permission: ORGANIZATION_PERMISSION.invitationsManage,
      scope: { organizationId: input.organizationId },
    });
    if (!permission.isOk()) return permission;

    const invitation = await this.deps.invitations.findById(
      input.organizationId,
      input.invitationId,
    );
    if (!invitation || invitation.competitionId) return err(invitationNotFound());

    const now = this.deps.clock.now();
    const status = invitationStatusAt(invitation, now);
    if (status !== INVITATION_STATUS.pending) return settled(status);
    if (await this.deps.invitations.revokePending(input.organizationId, invitation.id, now))
      return ok(undefined);

    // Lost the row to a concurrent claim or expiry: answer from what won.
    const current = await this.deps.invitations.findById(input.organizationId, invitation.id);
    if (!current) return err(invitationNotFound());
    const currentStatus = invitationStatusAt(current, now);
    if (currentStatus === INVITATION_STATUS.pending) {
      throw new Panic(`Invitation ${invitation.id} refused revocation while still pending`);
    }
    return settled(currentStatus);
  }
}

function invitationNotFound(): InvitationNotFound {
  return new InvitationNotFound({
    code: "organizations.invitation_not_found",
    message: "Invitation not found",
  });
}

function settled(
  status: Exclude<InvitationStatus, "pending">,
): Result<void, InvitationAlreadyDecided> {
  if (status === INVITATION_STATUS.revoked) return ok(undefined);
  return err(
    new InvitationAlreadyDecided({
      code: "organizations.invitation_already_decided",
      message: `Invitation is already ${status}`,
      status,
    }),
  );
}
