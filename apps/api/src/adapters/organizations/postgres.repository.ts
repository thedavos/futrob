import type {
  OrgMembershipRole,
  InvitationRepository,
  MembershipRepository,
  MembershipSummary,
  InvitationStatus,
  MultiRedemptionClaim,
  OrganizationInvitation,
  OrganizationInvitationListQuery,
  OrganizationLogo,
  OrganizationMembership,
} from "@futrob/organizations";
import { orgMembershipRoleSchema } from "@futrob/api-contracts";
import {
  asActorId,
  asOrganizationId,
  Panic,
  type ActorId,
  type OrganizationId,
} from "@futrob/shared-kernel";
import { INVITATION_STATUS, parseOrganizationLogo, REDEEM_POLICY } from "@futrob/organizations";
import type { Pool } from "pg";
import { z } from "zod";
import { pgTextSchema, pgTimestampSchema } from "@/adapters/persistence/pg-scalar.ts";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";
import {
  INVITATION_COLUMNS,
  invitationRowSchema,
  rehydrateInvitation,
  rehydrateMembership,
} from "./in-memory.repository.ts";

const membershipSummaryRowSchema = z.object({
  organization_id: pgTextSchema,
  organization_name: pgTextSchema,
  organization_slug: pgTextSchema,
  organization_logo_kind: z.enum(["monogram", "upload"]),
  organization_logo_value: pgTextSchema.nullable(),
  role: orgMembershipRoleSchema,
});

const membershipRowSchema = z.object({
  organization_id: pgTextSchema,
  actor_id: pgTextSchema,
  role: orgMembershipRoleSchema,
  created_at: pgTimestampSchema,
});

const invitationClaimRowSchema = invitationRowSchema.extend({
  newly_claimed: z.boolean(),
});

/*
 * SQL mirror of `invitationStatusAt`. `max_redemptions` is non-null for every `multi`
 * row (check constraint), and the IS NOT NULL keeps the predicate two-valued anyway.
 */
const EXHAUSTED_SQL = `(redeem_policy = 'multi' AND max_redemptions IS NOT NULL
  AND redeemed_count >= max_redemptions)`;

function pendingAtSql(nowParam: string): string {
  return `(status = 'pending' AND expires_at > ${nowParam} AND NOT ${EXHAUSTED_SQL})`;
}

function statusAtSql(status: InvitationStatus, nowParam: string): string {
  switch (status) {
    case INVITATION_STATUS.revoked:
      return `(status = 'revoked')`;
    case INVITATION_STATUS.accepted:
      return `(status = 'accepted' OR (status <> 'revoked' AND ${EXHAUSTED_SQL}))`;
    case INVITATION_STATUS.expired:
      return `(status IN ('pending', 'expired') AND NOT ${EXHAUSTED_SQL}
        AND (status = 'expired' OR expires_at <= ${nowParam}))`;
    case INVITATION_STATUS.pending:
      return pendingAtSql(nowParam);
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

function logoFromColumns(
  organizationId: OrganizationId,
  kind: "monogram" | "upload",
  value: string | null,
): OrganizationLogo {
  const logo = parseOrganizationLogo(
    kind === "upload" ? { kind, key: value ?? "" } : { kind },
    organizationId,
  );
  if (!logo) throw new Panic(`Stored organization ${organizationId} has an invalid logo`);
  return logo;
}

export class PostgresMembershipRepository implements MembershipRepository {
  constructor(private readonly pool: Pool) {}

  async add(membership: OrganizationMembership): Promise<void> {
    await getPgExecutor(this.pool).query(
      `INSERT INTO organization_memberships (organization_id, actor_id, role, created_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (organization_id, actor_id) DO NOTHING`,
      [
        membership.organizationId,
        membership.actorId,
        membership.role,
        membership.createdAt.toISOString(),
      ],
    );
  }

  async findByActor(actorId: ActorId): Promise<MembershipSummary[]> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT m.organization_id, o.name AS organization_name, o.slug AS organization_slug,
              o.logo_kind AS organization_logo_kind, o.logo_value AS organization_logo_value, m.role
       FROM organization_memberships m
       INNER JOIN organizations o ON o.id = m.organization_id
       WHERE m.actor_id = $1
       ORDER BY o.name ASC`,
      [actorId],
    );

    return result.rows.map((row) => {
      const parsed = membershipSummaryRowSchema.parse(row);
      return {
        organizationId: asOrganizationId(parsed.organization_id),
        organizationName: parsed.organization_name,
        organizationSlug: parsed.organization_slug,
        organizationLogo: logoFromColumns(
          asOrganizationId(parsed.organization_id),
          parsed.organization_logo_kind,
          parsed.organization_logo_value,
        ),
        role: parsed.role,
      } satisfies MembershipSummary;
    });
  }

  async findByOrgAndActor(
    organizationId: OrganizationId,
    actorId: ActorId,
  ): Promise<OrganizationMembership | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT organization_id, actor_id, role, created_at
       FROM organization_memberships
       WHERE organization_id = $1 AND actor_id = $2`,
      [organizationId, actorId],
    );
    const row = result.rows[0];
    return row ? rehydrateMembership(membershipRowSchema.parse(row)) : null;
  }

  async listByOrganization(
    organizationId: OrganizationId,
    limit: number,
  ): Promise<readonly OrganizationMembership[]> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT organization_id, actor_id, role, created_at
       FROM organization_memberships
       WHERE organization_id = $1
       ORDER BY created_at ASC, actor_id ASC
       LIMIT $2`,
      [organizationId, limit],
    );
    return result.rows.map((row) => rehydrateMembership(membershipRowSchema.parse(row)));
  }

  async updateRole(membership: OrganizationMembership): Promise<OrganizationMembership> {
    const result = await getPgExecutor(this.pool).query(
      `UPDATE organization_memberships SET role = $3
       WHERE organization_id = $1 AND actor_id = $2
       RETURNING organization_id, actor_id, role, created_at`,
      [membership.organizationId, membership.actorId, membership.role],
    );
    return rehydrateMembership(membershipRowSchema.parse(result.rows[0]));
  }

  async updateRoleProtectingLastOrganizer(
    membership: OrganizationMembership,
  ): Promise<OrganizationMembership | null> {
    const executor = getPgExecutor(this.pool);
    await executor.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [
      membership.organizationId,
    ]);
    const result = await executor.query(
      `UPDATE organization_memberships
       SET role = $3
       WHERE organization_id = $1
         AND actor_id = $2
         AND (
           role <> 'organizer'
           OR $3 = 'organizer'
           OR (
             SELECT COUNT(*) FROM organization_memberships
             WHERE organization_id = $1 AND role = 'organizer'
           ) > 1
         )
       RETURNING organization_id, actor_id, role, created_at`,
      [membership.organizationId, membership.actorId, membership.role],
    );
    return result.rows[0] ? rehydrateMembership(membershipRowSchema.parse(result.rows[0])) : null;
  }

  async listActorIdsByRole(
    organizationId: OrganizationId,
    role: OrgMembershipRole,
  ): Promise<readonly ActorId[]> {
    const result = await getPgExecutor(this.pool).query<{ actor_id: string }>(
      `SELECT actor_id FROM organization_memberships
       WHERE organization_id = $1 AND role = $2`,
      [organizationId, role],
    );
    return result.rows.map((row) => asActorId(row.actor_id));
  }
}

export class PostgresInvitationRepository implements InvitationRepository {
  constructor(private readonly pool: Pool) {}

  async create(invitation: OrganizationInvitation): Promise<void> {
    await getPgExecutor(this.pool).query(
      `INSERT INTO organization_invitations (
         id, organization_id, competition_id, role, token_hash, email, status,
         invited_by_actor_id, expires_at, accepted_by_actor_id, created_at,
         redeem_policy, max_redemptions, redeemed_count
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        invitation.id,
        invitation.organizationId,
        invitation.competitionId ?? null,
        invitation.role,
        invitation.tokenHash,
        invitation.email ?? null,
        invitation.status,
        invitation.invitedByActorId,
        invitation.expiresAt.toISOString(),
        invitation.acceptedByActorId ?? null,
        invitation.createdAt.toISOString(),
        invitation.redeemPolicy,
        invitation.maxRedemptions,
        invitation.redeemedCount,
      ],
    );
  }

  async findByTokenHash(tokenHash: string): Promise<OrganizationInvitation | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT ${INVITATION_COLUMNS}
       FROM organization_invitations WHERE token_hash = $1`,
      [tokenHash],
    );
    const row = result.rows[0];
    return row ? rehydrateInvitation(invitationRowSchema.parse(row)) : null;
  }

  async lockByTokenHash(tokenHash: string): Promise<OrganizationInvitation | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT ${INVITATION_COLUMNS}
       FROM organization_invitations WHERE token_hash = $1
       FOR UPDATE`,
      [tokenHash],
    );
    const row = result.rows[0];
    return row ? rehydrateInvitation(invitationRowSchema.parse(row)) : null;
  }

  async findById(
    organizationId: OrganizationId,
    id: string,
  ): Promise<OrganizationInvitation | null> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT ${INVITATION_COLUMNS}
       FROM organization_invitations WHERE organization_id = $1 AND id = $2`,
      [organizationId, id],
    );
    const row = result.rows[0];
    return row ? rehydrateInvitation(invitationRowSchema.parse(row)) : null;
  }

  async listByOrganization(
    query: OrganizationInvitationListQuery,
  ): Promise<readonly OrganizationInvitation[]> {
    // `clock` references `$3` even for statuses whose predicate ignores the time.
    // Cursors carry milliseconds, so order and compare at that precision or a row stored
    // with microseconds just after the cursor's row would be skipped.
    const result = await getPgExecutor(this.pool).query(
      `SELECT ${INVITATION_COLUMNS}
       FROM organization_invitations
       CROSS JOIN (SELECT $3::timestamptz AS now) AS clock
       WHERE organization_id = $1
         AND competition_id IS NULL
         AND ${statusAtSql(query.status, "clock.now")}
         AND ($4::timestamptz IS NULL
           OR (date_trunc('milliseconds', created_at), id) < ($4::timestamptz, $5::text))
       ORDER BY date_trunc('milliseconds', created_at) DESC, id DESC
       LIMIT $2`,
      [
        query.organizationId,
        query.limit,
        query.now.toISOString(),
        query.after?.createdAt.toISOString() ?? null,
        query.after?.id ?? null,
      ],
    );
    return result.rows.map((row) => rehydrateInvitation(invitationRowSchema.parse(row)));
  }

  async revokePending(
    organizationId: OrganizationId,
    id: string,
    now: Date,
  ): Promise<OrganizationInvitation | null> {
    const result = await getPgExecutor(this.pool).query(
      `UPDATE organization_invitations
       SET status = 'revoked'
       WHERE organization_id = $1 AND id = $2 AND ${pendingAtSql("$3")}
       RETURNING ${INVITATION_COLUMNS}`,
      [organizationId, id, now.toISOString()],
    );
    const row = result.rows[0];
    return row ? rehydrateInvitation(invitationRowSchema.parse(row)) : null;
  }

  async hasRedemption(invitationId: string, actorId: ActorId): Promise<boolean> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT 1
       FROM organization_invitation_redemptions
       WHERE invitation_id = $1 AND actor_id = $2
       LIMIT 1`,
      [invitationId, actorId],
    );
    return result.rowCount === 1;
  }

  async expirePending(
    organizationId: OrganizationId,
    id: string,
    now: Date,
  ): Promise<OrganizationInvitation | null> {
    const result = await getPgExecutor(this.pool).query(
      `UPDATE organization_invitations
       SET status = 'expired'
       WHERE organization_id = $1 AND id = $2 AND status = 'pending' AND expires_at <= $3
       RETURNING ${INVITATION_COLUMNS}`,
      [organizationId, id, now.toISOString()],
    );
    const row = result.rows[0];
    return row ? rehydrateInvitation(invitationRowSchema.parse(row)) : null;
  }

  async claimPending(
    tokenHash: string,
    actorId: ActorId,
    now: Date,
  ): Promise<OrganizationInvitation | null> {
    const result = await getPgExecutor(this.pool).query(
      `UPDATE organization_invitations
       SET status = $4,
           accepted_by_actor_id = $2
       WHERE token_hash = $1
         AND status = $5
         AND expires_at > $3
       RETURNING ${INVITATION_COLUMNS}`,
      [
        tokenHash,
        actorId,
        now.toISOString(),
        INVITATION_STATUS.accepted,
        INVITATION_STATUS.pending,
      ],
    );
    const row = result.rows[0];
    return row ? rehydrateInvitation(invitationRowSchema.parse(row)) : null;
  }

  async claimRedemption(
    tokenHash: string,
    actorId: ActorId,
    now: Date,
  ): Promise<MultiRedemptionClaim | null> {
    const result = await getPgExecutor(this.pool).query(
      `WITH invite AS (
         SELECT id, organization_id, competition_id, role, token_hash, email, status,
                invited_by_actor_id, expires_at, accepted_by_actor_id, created_at,
                redeem_policy, max_redemptions, redeemed_count
         FROM organization_invitations
         WHERE token_hash = $1
           AND redeem_policy = $4
           AND status = $5
           AND expires_at > $3
         FOR UPDATE
       ),
       ins AS (
         INSERT INTO organization_invitation_redemptions (invitation_id, actor_id, created_at)
         SELECT id, $2, $3 FROM invite WHERE redeemed_count < max_redemptions
         ON CONFLICT (invitation_id, actor_id) DO NOTHING
         RETURNING invitation_id
       ),
       bumped AS (
         UPDATE organization_invitations o
         SET redeemed_count = redeemed_count + 1
         FROM ins
         WHERE o.id = ins.invitation_id
         RETURNING o.id
       )
       SELECT
         invite.id, invite.organization_id, invite.competition_id, invite.role,
         invite.token_hash, invite.email, invite.status, invite.invited_by_actor_id,
         invite.expires_at, invite.accepted_by_actor_id, invite.created_at,
         invite.redeem_policy, invite.max_redemptions,
         invite.redeemed_count + (CASE WHEN bumped.id IS NOT NULL THEN 1 ELSE 0 END)
           AS redeemed_count,
         (bumped.id IS NOT NULL) AS newly_claimed
       FROM invite
       LEFT JOIN bumped ON bumped.id = invite.id`,
      [tokenHash, actorId, now.toISOString(), REDEEM_POLICY.multi, INVITATION_STATUS.pending],
    );
    const row = result.rows[0];
    if (!row) return null;
    const parsed = invitationClaimRowSchema.parse(row);
    if (!parsed.newly_claimed) {
      const alreadyRedeemed = await this.hasRedemption(parsed.id, actorId);
      if (!alreadyRedeemed) return null;
      return {
        invitation: rehydrateInvitation(parsed),
        outcome: "already-redeemed",
      };
    }
    return {
      invitation: rehydrateInvitation(parsed),
      outcome: "claimed",
    };
  }
}
