import type {
  OrgMembershipRole,
  InvitationRepository,
  MembershipRepository,
  MembershipSummary,
  MultiRedemptionClaim,
  Organization,
  OrganizationChanges,
  OrganizationInvitation,
  OrganizationInvitationListQuery,
  OrganizationMembership,
  OrganizationRepository,
} from "@futrob/organizations";
import {
  inviteRoleSchema,
  orgMembershipRoleSchema,
  redeemPolicySchema,
} from "@futrob/api-contracts";
import {
  compareInvitationListOrder,
  DEFAULT_ORGANIZATION_LOGO,
  INVITATION_STATUS,
  invitationStatusAt,
  parseOrganizationLogo,
  parseStoredOrganizationSlug,
  REDEEM_POLICY,
} from "@futrob/organizations";
import type { ActorId, OrganizationId } from "@futrob/shared-kernel";
import {
  asActorId,
  asCompetitionId,
  asOrganizationId,
  compareTime,
  Panic,
} from "@futrob/shared-kernel";
import { z } from "zod";
import { pgTextSchema, pgTimestampSchema } from "@/adapters/persistence/pg-scalar.ts";

const invitationStatusSchema = z.enum(["pending", "accepted", "revoked", "expired"]);

export class InMemoryOrganizationRepository implements OrganizationRepository {
  readonly byId = new Map<string, Organization>();

  // `create` and `update` check uniqueness and write without awaiting in between, so two
  // concurrent writers cannot interleave: the last one cannot restore what the first one changed.
  async create(organization: Organization): Promise<Organization | null> {
    const existing = organization.creationKey
      ? this.findOne((row) => row.creationKey === organization.creationKey)
      : null;
    if (existing) return existing;
    if (this.findOne((row) => row.normalizedName === organization.normalizedName)) return null;
    if (this.findOne((row) => row.slug === organization.slug)) return null;
    this.byId.set(organization.id, organization);
    return organization;
  }

  async update(id: OrganizationId, changes: OrganizationChanges): Promise<Organization | null> {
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
    const nameOwner = this.findOne((row) => row.normalizedName === next.normalizedName);
    if (nameOwner && nameOwner.id !== id) return null;
    const slugOwner = this.findOne((row) => row.slug === next.slug);
    if (slugOwner && slugOwner.id !== id) return null;
    this.byId.set(id, next);
    return next;
  }

  private findOne(matches: (organization: Organization) => boolean): Organization | null {
    for (const organization of this.byId.values()) {
      if (matches(organization)) return organization;
    }
    return null;
  }

  async getBySlug(slug: string): Promise<Organization | null> {
    return this.findOne((row) => row.slug === slug);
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

export class InMemoryMembershipRepository implements MembershipRepository {
  readonly rows: OrganizationMembership[] = [];

  constructor(private readonly organizations: InMemoryOrganizationRepository) {}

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
          organizationLogo: org?.logo ?? DEFAULT_ORGANIZATION_LOGO,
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
      .sort(compareMemberships)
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
    const index = this.rows.findIndex(
      (row) =>
        row.organizationId === membership.organizationId && row.actorId === membership.actorId,
    );
    if (index >= 0) this.rows[index] = membership;
    return membership;
  }

  async listActorIdsByRole(
    organizationId: OrganizationId,
    role: OrgMembershipRole,
  ): Promise<readonly ActorId[]> {
    return this.rows
      .filter((row) => row.organizationId === organizationId && row.role === role)
      .map((row) => row.actorId);
  }
}

function compareMemberships(left: OrganizationMembership, right: OrganizationMembership): number {
  const byTime = compareTime(left.createdAt, right.createdAt);
  if (byTime !== 0) return byTime;
  if (left.actorId < right.actorId) return -1;
  if (left.actorId > right.actorId) return 1;
  return 0;
}

export class InMemoryInvitationRepository implements InvitationRepository {
  readonly byHash = new Map<string, OrganizationInvitation>();
  readonly redemptionsByInvitationId = new Map<string, Set<ActorId>>();

  async create(invitation: OrganizationInvitation): Promise<void> {
    this.byHash.set(invitation.tokenHash, invitation);
  }

  async findByTokenHash(tokenHash: string): Promise<OrganizationInvitation | null> {
    return this.byHash.get(tokenHash) ?? null;
  }

  /** One process, no concurrent claimers to wait for. */
  lockByTokenHash(tokenHash: string): Promise<OrganizationInvitation | null> {
    return this.findByTokenHash(tokenHash);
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

  /**
   * Mirrors `PostgresInvitationRepository.claimRedemption`'s CAS semantics:
   * per-actor idempotency via the redemption set, cupo guarded by
   * `maxRedemptions`, never exceeded even under interleaved concurrent calls
   * (JS run-to-completion between awaits gives us the same guarantee the
   * Postgres row lock + guarded UPDATE gives in production).
   */
  async claimRedemption(
    tokenHash: string,
    actorId: ActorId,
    now: Date,
  ): Promise<MultiRedemptionClaim | null> {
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

/** Shared in-memory store used when DATABASE_URL is unset (local/dev/tests). */
export function createInMemoryOrganizationStore() {
  const organizations = new InMemoryOrganizationRepository();
  const memberships = new InMemoryMembershipRepository(organizations);
  const invitations = new InMemoryInvitationRepository();
  return { organizations, memberships, invitations };
}

export function rehydrateOrganization(row: {
  id: string;
  name: string;
  normalized_name?: string;
  slug: string;
  time_zone: string;
  logo_kind: "monogram" | "upload";
  logo_value: string | null;
  created_at: Date | string;
  created_by_actor_id: string;
  creation_key?: string | null;
}): Organization {
  const id = asOrganizationId(row.id);
  const slug = parseStoredOrganizationSlug(row.slug);
  const logo = parseOrganizationLogo(
    row.logo_kind === "upload"
      ? { kind: "upload", key: row.logo_value ?? "" }
      : { kind: "monogram" },
    id,
  );
  if (!slug || !logo) throw new Panic(`Stored organization ${row.id} has an invalid slug or logo`);
  return {
    id,
    name: row.name,
    normalizedName: row.normalized_name ?? row.name.trim().toLocaleLowerCase("es"),
    slug,
    timeZone: row.time_zone,
    logo,
    createdAt: new Date(row.created_at),
    createdByActorId: asActorId(row.created_by_actor_id),
    creationKey: row.creation_key ?? undefined,
  };
}

export function rehydrateMembership(row: {
  organization_id: string;
  actor_id: string;
  role: string;
  created_at: Date | string;
}): OrganizationMembership {
  return {
    organizationId: asOrganizationId(row.organization_id),
    actorId: asActorId(row.actor_id),
    role: orgMembershipRoleSchema.parse(row.role),
    createdAt: new Date(row.created_at),
  };
}

/** Column list shared by every `organization_invitations` SELECT/RETURNING clause. */
export const INVITATION_COLUMNS = `id, organization_id, competition_id, role, token_hash, email, status,
              invited_by_actor_id, expires_at, accepted_by_actor_id, created_at,
              redeem_policy, max_redemptions, redeemed_count`;

export interface InvitationRow {
  id: string;
  organization_id: string;
  competition_id?: string | null;
  role: string;
  token_hash: string;
  email: string | null;
  status: string;
  invited_by_actor_id: string;
  expires_at: Date | string;
  accepted_by_actor_id: string | null;
  created_at: Date | string;
  redeem_policy: string;
  max_redemptions: number | null;
  redeemed_count: number;
}

export const invitationRowSchema = z.object({
  id: pgTextSchema,
  organization_id: pgTextSchema,
  competition_id: pgTextSchema.nullable().optional(),
  role: inviteRoleSchema,
  token_hash: pgTextSchema,
  email: pgTextSchema.nullable(),
  status: invitationStatusSchema,
  invited_by_actor_id: pgTextSchema,
  expires_at: pgTimestampSchema,
  accepted_by_actor_id: pgTextSchema.nullable(),
  created_at: pgTimestampSchema,
  redeem_policy: redeemPolicySchema,
  max_redemptions: z.coerce.number().nullable(),
  redeemed_count: z.coerce.number(),
});

export function rehydrateInvitation(row: InvitationRow): OrganizationInvitation {
  const parsed = invitationRowSchema.parse(row);
  return {
    id: parsed.id,
    organizationId: asOrganizationId(parsed.organization_id),
    competitionId: parsed.competition_id ? asCompetitionId(parsed.competition_id) : null,
    role: parsed.role,
    tokenHash: parsed.token_hash,
    email: parsed.email,
    status: parsed.status,
    invitedByActorId: asActorId(parsed.invited_by_actor_id),
    expiresAt: parsed.expires_at,
    acceptedByActorId: parsed.accepted_by_actor_id ? asActorId(parsed.accepted_by_actor_id) : null,
    createdAt: parsed.created_at,
    redeemPolicy: parsed.redeem_policy,
    maxRedemptions: parsed.max_redemptions,
    redeemedCount: parsed.redeemed_count,
  };
}
