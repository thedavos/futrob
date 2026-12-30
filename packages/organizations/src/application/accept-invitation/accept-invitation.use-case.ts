import {
  err,
  ok,
  type Result,
  type ActorId,
  type ClockPort,
  type CompetitionId,
  type TransactionPort,
} from "@futrob/shared-kernel";
import type { InvitationRepository } from "../../domain/ports/invitation.repository.ts";
import type { InvitationTokenPort } from "../../domain/ports/invitation-token.port.ts";
import type { MembershipRepository } from "../../domain/ports/membership.repository.ts";
import type { OrganizationRepository } from "../../domain/ports/organization.repository.ts";
import { staffSeatError, type StaffSeatDependencies } from "../staff-seats.ts";
import type { MembershipSummary } from "../../domain/value-objects/post-auth-destination.ts";
import type {
  CompetitionInviteRole,
  OrgMembershipRole,
} from "../../domain/value-objects/organization-membership-role.ts";
import { isCompetitionInviteRole } from "../../domain/value-objects/organization-membership-role.ts";
import type { Organization } from "../../domain/entities/organization.ts";
import {
  INVITATION_STATUS,
  REDEEM_POLICY,
  type OrganizationInvitation,
} from "../../domain/entities/organization-invitation.ts";
import {
  InvitationExhausted,
  InvitationExpired,
  InvitationInvalid,
  InvitationNotFound,
  InvitationRevoked,
  OrganizationNotFound,
  type AcceptInvitationError,
} from "../../domain/errors/invitation.errors.ts";
import { assessInvitationEligibility } from "../../domain/policies/invitation-eligibility.ts";

export interface AcceptedInvitation extends Pick<
  MembershipSummary,
  "organizationId" | "organizationName" | "role"
> {
  readonly competitionId: CompetitionId | null;
  readonly competitionRole: CompetitionInviteRole | null;
}

export interface AcceptInvitationInput {
  readonly token: string;
  readonly actorId: ActorId;
  readonly requireCompetition?: boolean;
}

export class AcceptInvitationUseCase {
  constructor(
    private readonly deps: StaffSeatDependencies & {
      readonly organizations: OrganizationRepository;
      readonly memberships: MembershipRepository;
      readonly invitations: InvitationRepository;
      readonly clock: ClockPort;
      readonly verifiedEmail: (actorId: ActorId) => Promise<string | undefined>;
      readonly tokens: InvitationTokenPort;
      readonly transaction: TransactionPort;
    },
  ) {}

  /** One transaction holds the invitation row and the staff-seat lock until the membership is written. */
  execute(
    input: AcceptInvitationInput,
  ): Promise<Result<AcceptedInvitation, AcceptInvitationError>> {
    return this.deps.transaction.runInTransaction(() => this.executeInTransaction(input));
  }

  private async executeInTransaction(
    input: AcceptInvitationInput,
  ): Promise<Result<AcceptedInvitation, AcceptInvitationError>> {
    const tokenHash = this.deps.tokens.hashToken(input.token.trim());
    // Lock before reading the clock: any wait for a concurrent claimer happens first.
    const invitation = await this.deps.invitations.lockByTokenHash(tokenHash);

    if (!invitation) {
      return err(
        new InvitationNotFound({
          code: "organizations.invitation_not_found",
          message: "Invitation not found",
        }),
      );
    }
    const now = this.deps.clock.now();
    const actorAlreadyRedeemed =
      invitation.redeemPolicy === REDEEM_POLICY.multi
        ? await this.deps.invitations.hasRedemption(invitation.id, input.actorId)
        : false;
    const eligible = assessInvitationEligibility({
      invitation,
      actorId: input.actorId,
      verifiedEmail:
        invitation.email == null ? undefined : await this.deps.verifiedEmail(input.actorId),
      actorAlreadyRedeemed,
      now,
      requireCompetition: input.requireCompetition ?? false,
    });
    if (!eligible.isOk()) {
      if (InvitationExpired.is(eligible.error)) {
        await this.deps.invitations.expirePending(invitation.organizationId, invitation.id, now);
      }
      return err(eligible.error);
    }

    const organization = await this.deps.organizations.getById(invitation.organizationId);
    if (!organization) {
      return err(
        new OrganizationNotFound({
          code: "organizations.not_found",
          message: "Organization not found",
          organizationId: invitation.organizationId,
        }),
      );
    }

    if (invitation.status === INVITATION_STATUS.accepted) {
      return this.acceptedResult(organization, invitation, input.actorId);
    }

    const seats = await this.staffSeatErrorFor(invitation, input.actorId);
    if (seats) return err(seats);

    // Re-check after any wait on the staff-seat admission lock so an expired link cannot be claimed.
    const claimNow = this.deps.clock.now();
    if (invitation.expiresAt.getTime() <= claimNow.getTime()) {
      await this.deps.invitations.expirePending(invitation.organizationId, invitation.id, claimNow);
      return err(
        new InvitationExpired({
          code: "organizations.invitation_expired",
          message: "Invitation has expired",
        }),
      );
    }

    const claimed =
      invitation.redeemPolicy === REDEEM_POLICY.multi
        ? await this.claimMulti(tokenHash, input.actorId, claimNow)
        : await this.claimSingle(tokenHash, input.actorId, claimNow);
    if (!claimed.isOk()) {
      return claimed;
    }

    return this.finalizeAcceptance(organization, claimed.value, input.actorId, claimNow);
  }

  /** Checked before the claim so a full plan leaves the invitation redeemable later. */
  private async staffSeatErrorFor(invitation: OrganizationInvitation, actorId: ActorId) {
    if (competitionRoleForInvitation(invitation) === "staff") {
      return staffSeatError(this.deps, invitation.organizationId, actorId);
    }
    if (membershipRoleForInvitation(invitation) !== "staff") return null;
    // An existing member keeps their role on acceptance, so they take no seat.
    const existing = await this.deps.memberships.findByOrgAndActor(
      invitation.organizationId,
      actorId,
    );
    return existing ? null : staffSeatError(this.deps, invitation.organizationId, actorId);
  }

  private async claimSingle(
    tokenHash: string,
    actorId: ActorId,
    now: Date,
  ): Promise<Result<OrganizationInvitation, AcceptInvitationError>> {
    const claimed = await this.deps.invitations.claimPending(tokenHash, actorId, now);
    if (claimed) return ok(claimed);

    const current = await this.deps.invitations.findByTokenHash(tokenHash);
    return this.diagnoseClaimFailure(current, actorId, now);
  }

  private async claimMulti(
    tokenHash: string,
    actorId: ActorId,
    now: Date,
  ): Promise<Result<OrganizationInvitation, AcceptInvitationError>> {
    const claim = await this.deps.invitations.claimRedemption(tokenHash, actorId, now);
    if (claim) return ok(claim.invitation);

    const current = await this.deps.invitations.findByTokenHash(tokenHash);
    if (
      current &&
      current.status === INVITATION_STATUS.pending &&
      current.expiresAt.getTime() > now.getTime() &&
      current.redeemPolicy === REDEEM_POLICY.multi &&
      current.maxRedemptions !== null &&
      current.redeemedCount >= current.maxRedemptions
    ) {
      return err(
        new InvitationExhausted({
          code: "organizations.invitation_exhausted",
          message: "Invitation has reached its maximum number of redemptions",
        }),
      );
    }
    return this.diagnoseClaimFailure(current, actorId, now);
  }

  /** Shared diagnosis once an atomic claim primitive reports no eligible row. */
  private diagnoseClaimFailure(
    current: OrganizationInvitation | null,
    actorId: ActorId,
    now: Date,
  ): Result<OrganizationInvitation, AcceptInvitationError> {
    if (!current) {
      return err(
        new InvitationNotFound({
          code: "organizations.invitation_not_found",
          message: "Invitation not found",
        }),
      );
    }
    if (current.status === INVITATION_STATUS.revoked) {
      return err(
        new InvitationRevoked({
          code: "organizations.invitation_revoked",
          message: "Invitation has been revoked",
        }),
      );
    }
    if (
      current.status === INVITATION_STATUS.expired ||
      current.expiresAt.getTime() <= now.getTime()
    ) {
      return err(
        new InvitationExpired({
          code: "organizations.invitation_expired",
          message: "Invitation has expired",
        }),
      );
    }
    if (current.status === INVITATION_STATUS.accepted) {
      if (current.acceptedByActorId === actorId) {
        return ok(current);
      }
      return err(
        new InvitationInvalid({
          code: "organizations.invitation_invalid",
          message: "Invitation is no longer valid",
        }),
      );
    }
    return err(
      new InvitationInvalid({
        code: "organizations.invitation_invalid",
        message: "Invitation is no longer valid",
      }),
    );
  }

  private async finalizeAcceptance(
    organization: Organization,
    claimed: OrganizationInvitation,
    actorId: ActorId,
    now: Date,
  ): Promise<Result<AcceptedInvitation, AcceptInvitationError>> {
    const existing = await this.deps.memberships.findByOrgAndActor(claimed.organizationId, actorId);
    const membershipRole = membershipRoleForInvitation(claimed);
    if (!existing) {
      await this.deps.memberships.add({
        organizationId: claimed.organizationId,
        actorId,
        role: membershipRole,
        createdAt: now,
      });
    }

    return ok({
      organizationId: organization.id,
      organizationName: organization.name,
      role: existing?.role ?? membershipRole,
      competitionId: claimed.competitionId ?? null,
      competitionRole: competitionRoleForInvitation(claimed),
    });
  }

  private async acceptedResult(
    organization: Organization,
    invitation: OrganizationInvitation,
    actorId: ActorId,
  ): Promise<Result<AcceptedInvitation, AcceptInvitationError>> {
    if (invitation.acceptedByActorId === actorId) {
      const existing = await this.deps.memberships.findByOrgAndActor(
        invitation.organizationId,
        actorId,
      );
      return ok({
        organizationId: organization.id,
        organizationName: organization.name,
        role: existing?.role ?? membershipRoleForInvitation(invitation),
        competitionId: invitation.competitionId ?? null,
        competitionRole: competitionRoleForInvitation(invitation),
      });
    }
    return err(
      new InvitationInvalid({
        code: "organizations.invitation_invalid",
        message: "Invitation is no longer valid",
      }),
    );
  }
}

function membershipRoleForInvitation(invitation: OrganizationInvitation): OrgMembershipRole {
  if (invitation.competitionId) {
    return "member";
  }
  return invitation.role === "staff" ? "staff" : "member";
}

function competitionRoleForInvitation(
  invitation: OrganizationInvitation,
): CompetitionInviteRole | null {
  if (!invitation.competitionId || !isCompetitionInviteRole(invitation.role)) {
    return null;
  }
  return invitation.role;
}
