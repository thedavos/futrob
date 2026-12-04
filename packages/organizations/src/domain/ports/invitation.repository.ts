import type { ActorId, OrganizationId } from "@futrob/shared-kernel";
import type {
  InvitationListPosition,
  InvitationStatus,
  OrganizationInvitation,
} from "../entities/organization-invitation.ts";

export interface OrganizationInvitationListQuery {
  readonly organizationId: OrganizationId;
  /** Matched against `invitationStatusAt(invitation, now)`, not the stored status. */
  readonly status: InvitationStatus;
  readonly now: Date;
  readonly limit: number;
  /** Only invitations strictly after this position in `compareInvitationListOrder`. */
  readonly after?: InvitationListPosition;
}

/**
 * Outcome of an atomic `multi` redemption attempt via `claimRedemption`.
 * `already-redeemed` is the idempotent path: `actorId` had already consumed
 * a cupo slot on a previous call, so no additional slot is taken.
 */
export interface MultiRedemptionClaim {
  readonly invitation: OrganizationInvitation;
  readonly outcome: "claimed" | "already-redeemed";
}

/**
 * Persistence for organization access invitations. Supports both `single`
 * (1:1, unchanged) and `multi` (1:N, cupo-bounded) redemption policies.
 * Roster/plantilla invitations stay in the teams BC.
 */
export interface InvitationRepository {
  create(invitation: OrganizationInvitation): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<OrganizationInvitation | null>;
  findById(organizationId: OrganizationId, id: string): Promise<OrganizationInvitation | null>;
  /** Organization-scope invitations only (no competition), in `compareInvitationListOrder`. */
  listByOrganization(
    query: OrganizationInvitationListQuery,
  ): Promise<readonly OrganizationInvitation[]>;
  /**
   * Atomically revoke the invitation only while it is still pending at `now`
   * (stored pending, unexpired, cupo not exhausted). Serializes with `claimPending`
   * and `claimRedemption`, so exactly one of a revoke and a concurrent claim wins.
   * Returns the revoked invitation, or `null` when it no longer was pending.
   */
  revokePending(
    organizationId: OrganizationId,
    id: string,
    now: Date,
  ): Promise<OrganizationInvitation | null>;
  /**
   * `findByTokenHash` that, inside a transaction, holds the invitation row until commit.
   * Acceptance reads it before the clock, so a claim that waited for a concurrent claimer
   * judges expiry against a "now" taken after that wait, not before it.
   */
  lockByTokenHash(tokenHash: string): Promise<OrganizationInvitation | null>;
  hasRedemption(invitationId: string, actorId: ActorId): Promise<boolean>;
  /**
   * Write back a lapsed expiry: move the invitation from stored `pending` to `expired`
   * only while it is still stored `pending` and `expiresAt` has passed at `now`, so a
   * revocation or claim that committed after the caller read the row is kept.
   * Returns the expired invitation, or `null` when nothing changed.
   */
  expirePending(
    organizationId: OrganizationId,
    id: string,
    now: Date,
  ): Promise<OrganizationInvitation | null>;
  /**
   * Atomically consume a pending, unexpired `single`-policy invitation for `actorId`.
   * Returns the accepted invitation, or `null` when no pending row matched.
   */
  claimPending(
    tokenHash: string,
    actorId: ActorId,
    now: Date,
  ): Promise<OrganizationInvitation | null>;
  /**
   * Atomically claim a cupo slot on a pending, unexpired `multi`-policy invitation
   * for `actorId`. Never lets concurrent callers exceed `maxRedemptions` distinct
   * actors. Returns `null` when the invitation is not an eligible pending `multi`
   * row (not found, wrong policy, expired, revoked) or when the cupo is exhausted
   * and `actorId` never redeemed it.
   */
  claimRedemption(
    tokenHash: string,
    actorId: ActorId,
    now: Date,
  ): Promise<MultiRedemptionClaim | null>;
}
