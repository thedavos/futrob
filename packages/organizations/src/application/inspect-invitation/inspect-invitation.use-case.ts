import {
  err,
  ok,
  type ActorId,
  type ClockPort,
  type CompetitionId,
  type OrganizationId,
  type Result,
} from "@futrob/shared-kernel";
import { REDEEM_POLICY } from "../../domain/entities/organization-invitation.ts";
import { InvitationInvalid, InvitationNotFound } from "../../domain/errors/invitation.errors.ts";
import {
  assessInvitationEligibility,
  type InvitationEligibilityError,
} from "../../domain/policies/invitation-eligibility.ts";
import type { InvitationTokenPort } from "../../domain/ports/invitation-token.port.ts";
import type { InvitationRepository } from "../../domain/ports/invitation.repository.ts";
import type { OrganizationRepository } from "../../domain/ports/organization.repository.ts";
import {
  isCompetitionInviteRole,
  isOrganizationInviteRole,
  type CompetitionInviteRole,
  type OrganizationInviteRole,
} from "../../domain/value-objects/organization-membership-role.ts";

export interface InspectInvitationInput {
  readonly token: string;
  readonly actorId: ActorId;
}

export type InspectInvitationError = InvitationNotFound | InvitationEligibilityError;

export type InspectedInvitation =
  | {
      readonly kind: "organization";
      readonly organizationId: OrganizationId;
      readonly organizationName: string;
      readonly role: OrganizationInviteRole;
      readonly expiresAt: Date;
    }
  | {
      readonly kind: "competition";
      readonly organizationId: OrganizationId;
      readonly organizationName: string;
      readonly competitionId: CompetitionId;
      readonly competitionRole: CompetitionInviteRole;
      readonly expiresAt: Date;
    };

/**
 * Read-only scope resolution for any organization or competition invitation token.
 * Validates eligibility against the stored invitation without mutating state or claiming a use.
 */
export class InspectInvitationUseCase {
  constructor(
    private readonly deps: {
      readonly organizations: OrganizationRepository;
      readonly invitations: InvitationRepository;
      readonly clock: ClockPort;
      readonly verifiedEmail: (actorId: ActorId) => Promise<string | undefined>;
      readonly tokens: InvitationTokenPort;
    },
  ) {}

  async execute(
    input: InspectInvitationInput,
  ): Promise<Result<InspectedInvitation, InspectInvitationError>> {
    const tokenHash = this.deps.tokens.hashToken(input.token.trim());
    const invitation = await this.deps.invitations.findByTokenHash(tokenHash);
    if (!invitation) {
      return err(
        new InvitationNotFound({
          code: "organizations.invitation_not_found",
          message: "Invitation not found",
        }),
      );
    }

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
      now: this.deps.clock.now(),
      requireCompetition: false,
    });
    if (!eligible.isOk()) return eligible;

    const organization = await this.deps.organizations.getById(invitation.organizationId);
    if (!organization) {
      return err(
        new InvitationInvalid({
          code: "organizations.invitation_invalid",
          message: "Invitation organization is unavailable",
        }),
      );
    }

    if (invitation.competitionId) {
      if (!isCompetitionInviteRole(invitation.role)) {
        return err(
          new InvitationInvalid({
            code: "organizations.invitation_invalid",
            message: "Invitation does not target a valid competition role",
          }),
        );
      }
      return ok({
        kind: "competition",
        organizationId: organization.id,
        organizationName: organization.name,
        competitionId: invitation.competitionId,
        competitionRole: invitation.role,
        expiresAt: invitation.expiresAt,
      });
    }

    if (!isOrganizationInviteRole(invitation.role)) {
      return err(
        new InvitationInvalid({
          code: "organizations.invitation_invalid",
          message: "Invitation does not target a valid organization role",
        }),
      );
    }

    return ok({
      kind: "organization",
      organizationId: organization.id,
      organizationName: organization.name,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
    });
  }
}
