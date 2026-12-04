import type { OrgMembershipRole } from "../domain/value-objects/organization-membership-role.ts";
import {
  asActorId,
  compareTime,
  Panic,
  type ActorId,
  type ClockPort,
  type IdGeneratorPort,
  type OrganizationId,
  type AuthorizationPort,
  type AuthorizationRequest,
  type EffectiveAccess,
} from "@futrob/shared-kernel";
import {
  normalizeOrganizationName,
  type Organization,
  type OrganizationChanges,
} from "../domain/entities/organization.ts";
import { DEFAULT_ORGANIZATION_LOGO } from "../domain/value-objects/organization-logo.ts";
import {
  parseOrganizationSlug,
  slugifyOrganizationText,
} from "../domain/value-objects/organization-slug.ts";
import { ORGANIZATION_ROLE_PERMISSIONS } from "../domain/policies/organization-permissions.ts";
import {
  compareInvitationListOrder,
  INVITATION_STATUS,
  invitationStatusAt,
  REDEEM_POLICY,
  type OrganizationInvitation,
} from "../domain/entities/organization-invitation.ts";
import type { OrganizationMembership } from "../domain/entities/organization-membership.ts";
import type {
  InvitationRepository,
  MultiRedemptionClaim,
  OrganizationInvitationListQuery,
} from "../domain/ports/invitation.repository.ts";
import type { InvitationTokenPort } from "../domain/ports/invitation-token.port.ts";
import type { MembershipRepository } from "../domain/ports/membership.repository.ts";
import type { OrganizationRepository } from "../domain/ports/organization.repository.ts";
import type { MembershipSummary } from "../domain/value-objects/post-auth-destination.ts";

const ORGANIZATION_PERMISSION_VALUES: ReadonlySet<string> = new Set(
  Object.values(ORGANIZATION_ROLE_PERMISSIONS).flat(),
);

/** A valid stored organization for tests that seed the repository directly. */
export function organizationFixture(input: {
  readonly id: OrganizationId;
  readonly name: string;
  readonly createdByActorId: ActorId;
  readonly createdAt: Date;
}): Organization {
  const slug = parseOrganizationSlug(slugifyOrganizationText(input.name));
  if (!slug) throw new Panic(`Fixture name ${input.name} does not produce a valid slug`);
  return {
    id: input.id,
    name: input.name,
    normalizedName: normalizeOrganizationName(input.name),
    slug,
    timeZone: "UTC",
    logo: DEFAULT_ORGANIZATION_LOGO,
    createdAt: input.createdAt,
    createdByActorId: input.createdByActorId,
  };
}

export class FakeClock implements ClockPort {
  constructor(private current: Date = new Date("2026-01-15T12:00:00.000Z")) {}

  now(): Date {
    return new Date(this.current.getTime());
  }

  advanceMs(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}

export class FakeIds implements IdGeneratorPort {
  private sequence = 0;

  generate(): string {
    this.sequence += 1;
    return `id-${this.sequence}`;
  }
}

export class FakeTokens implements InvitationTokenPort {
  private seq = 0;

  generatePlainToken(): string {
    this.seq += 1;
    return `plain-token-${this.seq}`;
  }

  hashToken(token: string): string {
    return `hash:${token}`;
  }
}

export class FakeOrganizationRepository implements OrganizationRepository {
  readonly byId = new Map<string, Organization>();

  async create(organization: Organization): Promise<Organization | null> {
    const existing = organization.creationKey
      ? await this.getByCreationKey(organization.creationKey)
      : null;
    if (existing) return existing;
    if (await this.getByNormalizedName(organization.normalizedName)) return null;
    if (await this.getBySlug(organization.slug)) return null;
    this.byId.set(organization.id, organization);
    return organization;
  }

  /** Runs between reading the stored organization and writing; lets tests interleave writers. */
  beforeUpdate: (() => Promise<void>) | null = null;

  async update(id: OrganizationId, changes: OrganizationChanges): Promise<Organization | null> {
    if (this.beforeUpdate) await this.beforeUpdate();
    // No await below: reading the stored row and writing it back cannot be interleaved.
    const current = this.byId.get(id);
    if (!current) return null;
    const next: Organization = {
      ...current,
      name: changes.name ?? current.name,
      normalizedName: changes.normalizedName ?? current.normalizedName,
      slug: changes.slug ?? current.slug,
      timeZone: changes.timeZone ?? current.timeZone,
      logo: changes.logo ?? current.logo,
    };
    const rows = [...this.byId.values()];
    const nameOwner = rows.find((row) => row.normalizedName === next.normalizedName);
    if (nameOwner && nameOwner.id !== id) return null;
    const slugOwner = rows.find((row) => row.slug === next.slug);
    if (slugOwner && slugOwner.id !== id) return null;
    this.byId.set(id, next);
    return next;
  }

  async getBySlug(slug: string): Promise<Organization | null> {
    return [...this.byId.values()].find((row) => row.slug === slug) ?? null;
  }

  async getByIds(ids: readonly OrganizationId[]): Promise<readonly Organization[]> {
    return [...new Set(ids)].flatMap((id) => {
      const organization = this.byId.get(id);
      return organization ? [organization] : [];
    });
  }

  async getById(id: OrganizationId): Promise<Organization | null> {
    return this.byId.get(id) ?? null;
  }

  async getByCreationKey(creationKey: string): Promise<Organization | null> {
    return [...this.byId.values()].find((row) => row.creationKey === creationKey) ?? null;
  }

  async getByNormalizedName(normalizedName: string): Promise<Organization | null> {
    return [...this.byId.values()].find((row) => row.normalizedName === normalizedName) ?? null;
  }
}

export class FakeMembershipRepository implements MembershipRepository {
  readonly rows: OrganizationMembership[] = [];

  constructor(private readonly organizations: FakeOrganizationRepository) {}

  async add(membership: OrganizationMembership): Promise<void> {
    if (
      !this.rows.some(
        (row) =>
          row.organizationId === membership.organizationId && row.actorId === membership.actorId,
      )
    ) {
      this.rows.push(membership);
    }
  }

  async findByActor(actorId: ActorId): Promise<MembershipSummary[]> {
    return this.rows
      .filter((row) => row.actorId === actorId)
      .map((row) => {
        const org = this.organizations.byId.get(row.organizationId);
        return {
          organizationId: row.organizationId,
          organizationName: org?.name ?? "unknown",
          organizationSlug: org?.slug ?? "unknown",
          organizationLogo: org?.logo ?? { kind: "monogram" },
          role: row.role,
        };
      });
  }

  async findByOrgAndActor(
    organizationId: OrganizationId,
    actorId: ActorId,
  ): Promise<OrganizationMembership | null> {
    return (
      this.rows.find((row) => row.organizationId === organizationId && row.actorId === actorId) ??
      null
    );
  }

  async listByOrganization(
    organizationId: OrganizationId,
    limit: number,
  ): Promise<readonly OrganizationMembership[]> {
    return this.rows
      .filter((row) => row.organizationId === organizationId)
      .sort((left, right) => compareMembershipOrder(left, right))
      .slice(0, limit);
  }

  async updateRole(membership: OrganizationMembership): Promise<OrganizationMembership> {
    const index = this.rows.findIndex(
      (row) =>
        row.organizationId === membership.organizationId && row.actorId === membership.actorId,
    );
    if (index >= 0) this.rows[index] = membership;
    return membership;
  }

  async updateRoleProtectingLastOrganizer(
    membership: OrganizationMembership,
  ): Promise<OrganizationMembership | null> {
    const current = this.rows.find(
      (row) =>
        row.organizationId === membership.organizationId && row.actorId === membership.actorId,
    );
    if (
      current?.role === "organizer" &&
      membership.role !== "organizer" &&
      this.rows.filter(
        (row) => row.organizationId === membership.organizationId && row.role === "organizer",
      ).length <= 1
    ) {
      return null;
    }
    return this.updateRole(membership);
  }

  async countByRole(organizationId: OrganizationId, role: OrgMembershipRole): Promise<number> {
    return this.rows.filter((row) => row.organizationId === organizationId && row.role === role)
      .length;
  }
}

function compareMembershipOrder(
  left: OrganizationMembership,
  right: OrganizationMembership,
): number {
  const byTime = compareTime(left.createdAt, right.createdAt);
  if (byTime !== 0) return byTime;
  if (left.actorId < right.actorId) return -1;
  if (left.actorId > right.actorId) return 1;
  return 0;
}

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

export function createOrgTestHarness() {
  const clock = new FakeClock();
  const ids = new FakeIds();
  const tokens = new FakeTokens();
  const organizations = new FakeOrganizationRepository();
  const memberships = new FakeMembershipRepository(organizations);
  const invitations = new FakeInvitationRepository();
  const authorization: AuthorizationPort = {
    async decide(request: AuthorizationRequest) {
      const membership = request.scope.organizationId
        ? await memberships.findByOrgAndActor(request.scope.organizationId, request.actorId)
        : null;
      const isOrganizationPermission = ORGANIZATION_PERMISSION_VALUES.has(request.permission);
      const rolePermissions: readonly string[] = membership
        ? ORGANIZATION_ROLE_PERMISSIONS[membership.role]
        : [];
      const allowed = membership
        ? isOrganizationPermission
          ? rolePermissions.includes(request.permission)
          : membership.role === "organizer" || membership.role === "staff"
        : false;
      return {
        allowed,
        permission: request.permission,
        scope: request.scope,
        reason: allowed ? "allowed" : "no-assignment",
      };
    },
    async getEffectiveAccess(input): Promise<EffectiveAccess> {
      return { actorId: input.actorId, scope: input.scope, roles: [], permissions: [] };
    },
  };

  let staffSeatLimit: number | null = null;

  return {
    clock,
    ids,
    tokens,
    organizations,
    memberships,
    invitations,
    authorization,
    staffSeats: { staffSeatLimit: async () => staffSeatLimit },
    setStaffSeatLimit(limit: number | null) {
      staffSeatLimit = limit;
    },
    actor: (value: string) => asActorId(value),
  };
}
