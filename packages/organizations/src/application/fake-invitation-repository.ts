import type { ActorId, OrganizationId } from "@futrob/shared-kernel";
import {
  compareInvitationListOrder,
  INVITATION_STATUS,
  invitationStatusAt,
  REDEEM_POLICY,
  type OrganizationInvitation,
} from "../domain/entities/organization-invitation.ts";
import type {
  InvitationRepository,
  MultiRedemptionClaim,
  OrganizationInvitationListQuery,
} from "../domain/ports/invitation.repository.ts";

export class FakeInvitationRepository implements InvitationRepository {
  readonly byHash = new Map<string, OrganizationInvitation>();
  readonly redemptionsByInvitationId = new Map<string, Set<ActorId>>();
  /** Yields before CAS so tests can overlap two accept calls that both saw pending. */
  beforeClaim: (() => Promise<void>) | null = null;
  /** Yields before the multi CAS so tests can overlap concurrent redemptions. */
  beforeRedeem: (() => Promise<void>) | null = null;
  /** Yields before the revoke CAS so tests can let a claim win the row first. */
  beforeRevoke: (() => Promise<void>) | null = null;
  /** Runs after acceptance read its copy, so tests can commit a change it did not see. */
  afterLock: (() => Promise<void>) | null = null;

  async create(invitation: OrganizationInvitation): Promise<void> {
    this.byHash.set(invitation.tokenHash, invitation);
  }

  async findByTokenHash(tokenHash: string): Promise<OrganizationInvitation | null> {
    return this.byHash.get(tokenHash) ?? null;
  }

  async lockByTokenHash(tokenHash: string): Promise<OrganizationInvitation | null> {
    const invitation = this.byHash.get(tokenHash) ?? null;
    if (this.afterLock) await this.afterLock();
    return invitation;
  }

  async findById(
    organizationId: OrganizationId,
    id: string,
  ): Promise<OrganizationInvitation | null> {
    return this.rowById(organizationId, id);
  }

  private rowById(organizationId: OrganizationId, id: string): OrganizationInvitation | null {
    return (
      [...this.byHash.values()].find(
        (row) => row.id === id && row.organizationId === organizationId,
      ) ?? null
    );
  }

  async listByOrganization(
    query: OrganizationInvitationListQuery,
  ): Promise<readonly OrganizationInvitation[]> {
    return [...this.byHash.values()]
      .filter(
        (row) =>
          row.organizationId === query.organizationId &&
          !row.competitionId &&
          invitationStatusAt(row, query.now) === query.status &&
          (!query.after || compareInvitationListOrder(row, query.after) > 0),
      )
      .sort(compareInvitationListOrder)
      .slice(0, query.limit);
  }

  async revokePending(
    organizationId: OrganizationId,
    id: string,
    now: Date,
  ): Promise<OrganizationInvitation | null> {
    if (this.beforeRevoke) await this.beforeRevoke();
    // No await between read and write: a concurrent claim cannot interleave.
    const current = this.rowById(organizationId, id);
    if (!current || invitationStatusAt(current, now) !== INVITATION_STATUS.pending) return null;
    const revoked: OrganizationInvitation = { ...current, status: INVITATION_STATUS.revoked };
    this.byHash.set(revoked.tokenHash, revoked);
    return revoked;
  }

  async hasRedemption(invitationId: string, actorId: ActorId): Promise<boolean> {
    return this.redemptionsByInvitationId.get(invitationId)?.has(actorId) ?? false;
  }

  async expirePending(
    organizationId: OrganizationId,
    id: string,
    now: Date,
  ): Promise<OrganizationInvitation | null> {
    const current = this.rowById(organizationId, id);
    const lapsed = current?.status === INVITATION_STATUS.pending && current.expiresAt <= now;
    if (!current || !lapsed) return null;
    const expired: OrganizationInvitation = { ...current, status: INVITATION_STATUS.expired };
    this.byHash.set(expired.tokenHash, expired);
    return expired;
  }

  async claimPending(
    tokenHash: string,
    actorId: ActorId,
    now: Date,
  ): Promise<OrganizationInvitation | null> {
    if (this.beforeClaim) {
      await this.beforeClaim();
    }
    const current = this.byHash.get(tokenHash);
    if (!current) return null;
    if (current.status !== INVITATION_STATUS.pending) return null;
    if (current.expiresAt.getTime() <= now.getTime()) return null;
    const accepted: OrganizationInvitation = {
      ...current,
      status: INVITATION_STATUS.accepted,
      acceptedByActorId: actorId,
    };
    this.byHash.set(tokenHash, accepted);
    return accepted;
  }

  async claimRedemption(
    tokenHash: string,
    actorId: ActorId,
    now: Date,
  ): Promise<MultiRedemptionClaim | null> {
    if (this.beforeRedeem) {
      await this.beforeRedeem();
    }
    const current = this.byHash.get(tokenHash);
    if (!current) return null;
    if (current.redeemPolicy !== REDEEM_POLICY.multi) return null;
    if (current.status !== INVITATION_STATUS.pending) return null;
    if (current.expiresAt.getTime() <= now.getTime()) return null;

    const redeemers = this.redemptionsByInvitationId.get(current.id) ?? new Set<ActorId>();
    if (redeemers.has(actorId)) {
      return { invitation: current, outcome: "already-redeemed" };
    }
    if (current.maxRedemptions === null || current.redeemedCount >= current.maxRedemptions) {
      return null;
    }

    redeemers.add(actorId);
    this.redemptionsByInvitationId.set(current.id, redeemers);
    const updated: OrganizationInvitation = {
      ...current,
      redeemedCount: current.redeemedCount + 1,
    };
    this.byHash.set(tokenHash, updated);
    return { invitation: updated, outcome: "claimed" };
  }
}
