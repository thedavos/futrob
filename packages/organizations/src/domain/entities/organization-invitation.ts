import {
  compareTime,
  type ActorId,
  type CompetitionId,
  type OrganizationId,
} from "@futrob/shared-kernel";
import type { InviteRole } from "../value-objects/organization-membership-role.ts";

export const INVITATION_STATUS = {
  pending: "pending",
  accepted: "accepted",
  revoked: "revoked",
  expired: "expired",
} as const;

export type InvitationStatus = (typeof INVITATION_STATUS)[keyof typeof INVITATION_STATUS];

/**
 * `single` keeps today's 1:1 semantics (one claim, `status` flips to `accepted`).
 * `multi` allows up to `maxRedemptions` distinct actors to redeem the same link;
 * `status` stays `pending` until expiry/revocation and cupo is tracked via
 * `redeemedCount` plus the per-actor redemption ledger (see `InvitationRepository`).
 */
export const REDEEM_POLICY = {
  single: "single",
  multi: "multi",
} as const;

export type RedeemPolicy = (typeof REDEEM_POLICY)[keyof typeof REDEEM_POLICY];

export interface OrganizationInvitation {
  readonly id: string;
  readonly organizationId: OrganizationId;
  readonly competitionId?: CompetitionId | null;
  readonly role: InviteRole;
  readonly tokenHash: string;
  readonly email?: string | null;
  readonly status: InvitationStatus;
  readonly invitedByActorId: ActorId;
  readonly expiresAt: Date;
  readonly acceptedByActorId?: ActorId | null;
  readonly createdAt: Date;
  readonly redeemPolicy: RedeemPolicy;
  /** Required (positive integer) when `redeemPolicy` is `multi`; `null` for `single`. */
  readonly maxRedemptions: number | null;
  /** Count of distinct actors who have redeemed this invitation so far. */
  readonly redeemedCount: number;
}

/**
 * The status an organizer sees at `now`. Stored `status` lags reality: expiry is only
 * written back lazily, and a `multi` link stays `pending` after its last cupo is taken.
 * Persistence adapters filter and revoke with the same rules.
 */
export function invitationStatusAt(
  invitation: OrganizationInvitation,
  now: Date,
): InvitationStatus {
  if (invitation.status === INVITATION_STATUS.revoked) return INVITATION_STATUS.revoked;
  if (invitation.status === INVITATION_STATUS.accepted) return INVITATION_STATUS.accepted;
  if (
    invitation.redeemPolicy === REDEEM_POLICY.multi &&
    invitation.maxRedemptions !== null &&
    invitation.redeemedCount >= invitation.maxRedemptions
  ) {
    return INVITATION_STATUS.accepted;
  }
  if (
    invitation.status === INVITATION_STATUS.expired ||
    invitation.expiresAt.getTime() <= now.getTime()
  ) {
    return INVITATION_STATUS.expired;
  }
  return INVITATION_STATUS.pending;
}

/** Where an organizer stands in an invitation list: the last invitation they saw. */
export interface InvitationListPosition {
  readonly createdAt: Date;
  readonly id: string;
}

/**
 * Invitation list order: newest first, ties broken by id descending, so a page boundary
 * between invitations created in the same instant is still exact.
 */
export function compareInvitationListOrder(
  left: InvitationListPosition,
  right: InvitationListPosition,
): number {
  const byTime = compareTime(right.createdAt, left.createdAt);
  if (byTime !== 0) return byTime;
  if (left.id === right.id) return 0;
  return left.id > right.id ? -1 : 1;
}
