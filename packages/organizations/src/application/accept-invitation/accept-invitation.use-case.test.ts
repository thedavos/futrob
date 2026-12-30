import { describe, expect, it } from "vite-plus/test";
import { unwrapErr } from "@futrob/test-support";
import { asCompetitionId } from "@futrob/shared-kernel";
import { INVITATION_STATUS } from "../../domain/entities/organization-invitation.ts";
import {
  InvitationExhausted,
  InvitationExpired,
  InvitationInvalid,
  InvitationRevoked,
} from "../../domain/errors/invitation.errors.ts";
import { InspectCompetitionInvitationUseCase } from "../inspect-competition-invitation/inspect-competition-invitation.use-case.ts";
import { AcceptInvitationUseCase } from "./accept-invitation.use-case.ts";
import { CreateInvitationUseCase } from "../create-invitation/create-invitation.use-case.ts";
import { CreateOrganizationUseCase } from "../create-organization/create-organization.use-case.ts";
import { createOrgTestHarness } from "../test-harness.ts";

describe("AcceptInvitationUseCase", () => {
  it("accepts an invitation with the invite role and is idempotent on double accept", async () => {
    const harness = createOrgTestHarness();
    const createOrg = new CreateOrganizationUseCase(harness);
    const createInvite = new CreateInvitationUseCase(harness);
    const acceptInvite = new AcceptInvitationUseCase(harness);
    const organizer = harness.actor("org-owner");
    const captain = harness.actor("captain-1");

    const org = await createOrg.execute({ timeZone: "UTC", name: "Club", actorId: organizer });
    expect(org.isOk()).toBe(true);
    if (!org.isOk()) {
      return;
    }

    const invite = await createInvite.execute({
      organizationId: org.value.organization.id,
      competitionId: asCompetitionId("competition-1"),
      role: "captain",
      invitedByActorId: organizer,
    });
    expect(invite.isOk()).toBe(true);
    if (!invite.isOk()) {
      return;
    }

    const first = await acceptInvite.execute({ token: invite.value.token, actorId: captain });
    const second = await acceptInvite.execute({ token: invite.value.token, actorId: captain });

    expect(first.isOk()).toBe(true);
    expect(second.isOk()).toBe(true);
    if (!first.isOk() || !second.isOk()) {
      return;
    }

    expect(first.value.role).toBe("member");
    expect(first.value.competitionRole).toBe("captain");
    expect(second.value).toEqual(first.value);
    expect(await harness.memberships.findByActor(captain)).toHaveLength(1);
  });

  it("reserves a directed invitation for the verified recipient at preview and redemption", async () => {
    const harness = createOrgTestHarness();
    const organizer = harness.actor("organizer");
    const target = harness.actor("target");
    const other = harness.actor("other");
    const organization = await new CreateOrganizationUseCase(harness).execute({
      actorId: organizer,
      name: "Liga",
      timeZone: "UTC",
    });
    if (!organization.isOk()) throw organization.error;
    const created = await new CreateInvitationUseCase(harness).execute({
      organizationId: organization.value.organization.id,
      competitionId: asCompetitionId("cup"),
      invitedByActorId: organizer,
      role: "staff",
      email: "Target@example.test",
    });
    if (!created.isOk()) throw created.error;
    const { token } = created.value;
    const addresses = new Map([[other, "other@example.test"]]);
    const deps = { ...harness, verifiedEmail: async (id: typeof target) => addresses.get(id) };
    const preview = new InspectCompetitionInvitationUseCase(deps);
    const accept = new AcceptInvitationUseCase(deps);
    for (const actorId of [other, target]) {
      expect(unwrapErr(await preview.execute({ actorId, token }))).toBeInstanceOf(
        InvitationInvalid,
      );
      expect(unwrapErr(await accept.execute({ actorId, token }))).toBeInstanceOf(InvitationInvalid);
      expect(await harness.memberships.findByActor(actorId)).toEqual([]);
    }
    addresses.set(target, "target@example.test");
    expect((await preview.execute({ actorId: target, token })).isOk()).toBe(true);
    expect((await accept.execute({ actorId: target, token })).isOk()).toBe(true);
    expect(await harness.memberships.findByActor(target)).toHaveLength(1);
  });

  it("rejects expired invitations", async () => {
    const harness = createOrgTestHarness();
    const createOrg = new CreateOrganizationUseCase(harness);
    const createInvite = new CreateInvitationUseCase(harness);
    const acceptInvite = new AcceptInvitationUseCase(harness);
    const organizer = harness.actor("org-owner");

    const org = await createOrg.execute({ timeZone: "UTC", name: "Club", actorId: organizer });
    expect(org.isOk()).toBe(true);
    if (!org.isOk()) {
      return;
    }

    const invite = await createInvite.execute({
      organizationId: org.value.organization.id,
      role: "staff",
      invitedByActorId: organizer,
      expiresInMs: 1_000,
    });
    expect(invite.isOk()).toBe(true);
    if (!invite.isOk()) {
      return;
    }

    harness.clock.advanceMs(2_000);

    const result = await acceptInvite.execute({
      token: invite.value.token,
      actorId: harness.actor("late"),
    });

    expect(result.isOk()).toBe(false);
    if (result.isOk()) {
      return;
    }
    expect(InvitationExpired.is(result.error)).toBe(true);
    expect(result.error.code).toBe("organizations.invitation_expired");
  });

  it("rejects revoked invitations", async () => {
    const harness = createOrgTestHarness();
    const createOrg = new CreateOrganizationUseCase(harness);
    const createInvite = new CreateInvitationUseCase(harness);
    const acceptInvite = new AcceptInvitationUseCase(harness);
    const organizer = harness.actor("org-owner");

    const org = await createOrg.execute({ timeZone: "UTC", name: "Club", actorId: organizer });
    expect(org.isOk()).toBe(true);
    if (!org.isOk()) {
      return;
    }

    const invite = await createInvite.execute({
      organizationId: org.value.organization.id,
      role: "staff",
      invitedByActorId: organizer,
    });
    expect(invite.isOk()).toBe(true);
    if (!invite.isOk()) {
      return;
    }

    const stored = await harness.invitations.findByTokenHash(
      harness.tokens.hashToken(invite.value.token),
    );
    expect(stored).not.toBeNull();
    if (!stored) {
      return;
    }
    harness.invitations.byHash.set(stored.tokenHash, {
      ...stored,
      status: INVITATION_STATUS.revoked,
    });

    const result = await acceptInvite.execute({
      token: invite.value.token,
      actorId: harness.actor("revoked-user"),
    });

    expect(result.isOk()).toBe(false);
    if (result.isOk()) {
      return;
    }
    expect(InvitationRevoked.is(result.error)).toBe(true);
    expect(result.error.code).toBe("organizations.invitation_revoked");
  });

  it("requires a competition-scoped invitation when requested by onboarding", async () => {
    const harness = createOrgTestHarness();
    const createOrg = new CreateOrganizationUseCase(harness);
    const createInvite = new CreateInvitationUseCase(harness);
    const acceptInvite = new AcceptInvitationUseCase(harness);
    const organizer = harness.actor("org-owner");
    const player = harness.actor("player-1");
    const org = await createOrg.execute({ timeZone: "UTC", name: "Club", actorId: organizer });
    expect(org.isOk()).toBe(true);
    if (!org.isOk()) return;

    const organizationInvite = await createInvite.execute({
      organizationId: org.value.organization.id,
      role: "staff",
      invitedByActorId: organizer,
    });
    expect(organizationInvite.isOk()).toBe(true);
    if (!organizationInvite.isOk()) return;

    const rejected = await acceptInvite.execute({
      token: organizationInvite.value.token,
      actorId: player,
      requireCompetition: true,
    });
    const rejectedError = unwrapErr(rejected);
    expect(InvitationInvalid.is(rejectedError)).toBe(true);
    expect(rejectedError.code).toBe("organizations.invitation_invalid");
    expect(await harness.memberships.findByActor(player)).toHaveLength(0);

    const competitionInvite = await createInvite.execute({
      organizationId: org.value.organization.id,
      competitionId: asCompetitionId("competition-1"),
      role: "player",
      invitedByActorId: organizer,
    });
    expect(competitionInvite.isOk()).toBe(true);
    if (!competitionInvite.isOk()) return;

    const accepted = await acceptInvite.execute({
      token: competitionInvite.value.token,
      actorId: player,
      requireCompetition: true,
    });
    expect(accepted.isOk()).toBe(true);
    if (!accepted.isOk()) return;
    expect(accepted.value).toMatchObject({
      competitionId: "competition-1",
      competitionRole: "player",
    });
  });

  it("rejects a second distinct actor after the invitation was accepted", async () => {
    const harness = createOrgTestHarness();
    const createOrg = new CreateOrganizationUseCase(harness);
    const createInvite = new CreateInvitationUseCase(harness);
    const acceptInvite = new AcceptInvitationUseCase(harness);
    const organizer = harness.actor("org-owner");
    const winner = harness.actor("winner");
    const loser = harness.actor("loser");

    const org = await createOrg.execute({ timeZone: "UTC", name: "Club", actorId: organizer });
    expect(org.isOk()).toBe(true);
    if (!org.isOk()) return;

    const invite = await createInvite.execute({
      organizationId: org.value.organization.id,
      competitionId: asCompetitionId("competition-1"),
      role: "player",
      invitedByActorId: organizer,
    });
    expect(invite.isOk()).toBe(true);
    if (!invite.isOk()) return;

    const first = await acceptInvite.execute({ token: invite.value.token, actorId: winner });
    const second = await acceptInvite.execute({ token: invite.value.token, actorId: loser });

    expect(first.isOk()).toBe(true);
    const secondError = unwrapErr(second);
    expect(InvitationInvalid.is(secondError)).toBe(true);
    expect(secondError.code).toBe("organizations.invitation_invalid");
    expect(await harness.memberships.findByActor(winner)).toHaveLength(1);
    expect(await harness.memberships.findByActor(loser)).toHaveLength(0);
  });

  it("only one of two concurrent distinct actors wins the claim", async () => {
    const harness = createOrgTestHarness();
    const createOrg = new CreateOrganizationUseCase(harness);
    const createInvite = new CreateInvitationUseCase(harness);
    const acceptInvite = new AcceptInvitationUseCase(harness);
    const organizer = harness.actor("org-owner");
    const actorA = harness.actor("actor-a");
    const actorB = harness.actor("actor-b");

    const org = await createOrg.execute({ timeZone: "UTC", name: "Club", actorId: organizer });
    expect(org.isOk()).toBe(true);
    if (!org.isOk()) return;

    const invite = await createInvite.execute({
      organizationId: org.value.organization.id,
      competitionId: asCompetitionId("competition-1"),
      role: "player",
      invitedByActorId: organizer,
    });
    expect(invite.isOk()).toBe(true);
    if (!invite.isOk()) return;

    let entered = 0;
    let releaseFirst: (() => void) | undefined;
    const firstAtClaim = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    harness.invitations.beforeClaim = async () => {
      entered += 1;
      if (entered === 1) {
        await firstAtClaim;
      } else {
        releaseFirst?.();
      }
    };

    const [resultA, resultB] = await Promise.all([
      acceptInvite.execute({ token: invite.value.token, actorId: actorA }),
      acceptInvite.execute({ token: invite.value.token, actorId: actorB }),
    ]);

    const outcomes = [resultA, resultB];
    const winners = outcomes.filter((r) => r.isOk());
    const losers = outcomes.filter((r) => !r.isOk());
    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(1);
    const concurrentLoser = losers[0];
    if (concurrentLoser === undefined) throw new Error("expected a losing claim");
    const concurrentLoserError = unwrapErr(concurrentLoser);
    expect(InvitationInvalid.is(concurrentLoserError)).toBe(true);
    expect(concurrentLoserError.code).toBe("organizations.invitation_invalid");

    const winnerId = resultA.isOk() ? actorA : actorB;
    const loserId = resultA.isOk() ? actorB : actorA;
    expect(await harness.memberships.findByActor(winnerId)).toHaveLength(1);
    expect(await harness.memberships.findByActor(loserId)).toHaveLength(0);
  });

  it("is idempotent when the same actor accepts concurrently", async () => {
    const harness = createOrgTestHarness();
    const createOrg = new CreateOrganizationUseCase(harness);
    const createInvite = new CreateInvitationUseCase(harness);
    const acceptInvite = new AcceptInvitationUseCase(harness);
    const organizer = harness.actor("org-owner");
    const player = harness.actor("player-1");

    const org = await createOrg.execute({ timeZone: "UTC", name: "Club", actorId: organizer });
    expect(org.isOk()).toBe(true);
    if (!org.isOk()) return;

    const invite = await createInvite.execute({
      organizationId: org.value.organization.id,
      competitionId: asCompetitionId("competition-1"),
      role: "player",
      invitedByActorId: organizer,
    });
    expect(invite.isOk()).toBe(true);
    if (!invite.isOk()) return;

    let entered = 0;
    let releaseFirst: (() => void) | undefined;
    const firstAtClaim = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    harness.invitations.beforeClaim = async () => {
      entered += 1;
      if (entered === 1) {
        await firstAtClaim;
      } else {
        releaseFirst?.();
      }
    };

    const [first, second] = await Promise.all([
      acceptInvite.execute({ token: invite.value.token, actorId: player }),
      acceptInvite.execute({ token: invite.value.token, actorId: player }),
    ]);

    expect(first.isOk()).toBe(true);
    expect(second.isOk()).toBe(true);
    if (!first.isOk() || !second.isOk()) return;
    expect(second.value).toEqual(first.value);
    expect(await harness.memberships.findByActor(player)).toHaveLength(1);
  });
});

describe("AcceptInvitationUseCase (redeemPolicy multi)", () => {
  it("allows up to maxRedemptions distinct actors then rejects the next one", async () => {
    const harness = createOrgTestHarness();
    const createOrg = new CreateOrganizationUseCase(harness);
    const createInvite = new CreateInvitationUseCase(harness);
    const acceptInvite = new AcceptInvitationUseCase(harness);
    const organizer = harness.actor("org-owner");

    const org = await createOrg.execute({ timeZone: "UTC", name: "Club", actorId: organizer });
    expect(org.isOk()).toBe(true);
    if (!org.isOk()) return;

    const invite = await createInvite.execute({
      organizationId: org.value.organization.id,
      competitionId: asCompetitionId("competition-1"),
      role: "player",
      invitedByActorId: organizer,
      redeemPolicy: "multi",
      maxRedemptions: 2,
    });
    expect(invite.isOk()).toBe(true);
    if (!invite.isOk()) return;

    const actorA = harness.actor("actor-a");
    const actorB = harness.actor("actor-b");
    const actorC = harness.actor("actor-c");

    const first = await acceptInvite.execute({ token: invite.value.token, actorId: actorA });
    const second = await acceptInvite.execute({ token: invite.value.token, actorId: actorB });
    const third = await acceptInvite.execute({ token: invite.value.token, actorId: actorC });

    expect(first.isOk()).toBe(true);
    expect(second.isOk()).toBe(true);
    const exhaustedError = unwrapErr(third);
    expect(InvitationExhausted.is(exhaustedError)).toBe(true);
    expect(exhaustedError.code).toBe("organizations.invitation_exhausted");
    expect(await harness.memberships.findByActor(actorA)).toHaveLength(1);
    expect(await harness.memberships.findByActor(actorB)).toHaveLength(1);
    expect(await harness.memberships.findByActor(actorC)).toHaveLength(0);
  });

  it("is idempotent when the same actor redeems the same multi invitation twice", async () => {
    const harness = createOrgTestHarness();
    const createOrg = new CreateOrganizationUseCase(harness);
    const createInvite = new CreateInvitationUseCase(harness);
    const acceptInvite = new AcceptInvitationUseCase(harness);
    const organizer = harness.actor("org-owner");
    const player = harness.actor("player-1");

    const org = await createOrg.execute({ timeZone: "UTC", name: "Club", actorId: organizer });
    expect(org.isOk()).toBe(true);
    if (!org.isOk()) return;

    const invite = await createInvite.execute({
      organizationId: org.value.organization.id,
      competitionId: asCompetitionId("competition-1"),
      role: "player",
      invitedByActorId: organizer,
      redeemPolicy: "multi",
      maxRedemptions: 3,
    });
    expect(invite.isOk()).toBe(true);
    if (!invite.isOk()) return;

    const first = await acceptInvite.execute({ token: invite.value.token, actorId: player });
    const second = await acceptInvite.execute({ token: invite.value.token, actorId: player });

    expect(first.isOk()).toBe(true);
    expect(second.isOk()).toBe(true);
    if (!first.isOk() || !second.isOk()) return;
    expect(second.value).toEqual(first.value);
    expect(await harness.memberships.findByActor(player)).toHaveLength(1);

    const stored = await harness.invitations.findByTokenHash(
      harness.tokens.hashToken(invite.value.token),
    );
    expect(stored?.redeemedCount).toBe(1);
  });

  it("claims cupo when an existing org member accepts a contextual multi invitation", async () => {
    const harness = createOrgTestHarness();
    const createOrg = new CreateOrganizationUseCase(harness);
    const createInvite = new CreateInvitationUseCase(harness);
    const acceptInvite = new AcceptInvitationUseCase(harness);
    const organizer = harness.actor("org-owner");
    const newcomer = harness.actor("newcomer");

    const org = await createOrg.execute({ timeZone: "UTC", name: "Club", actorId: organizer });
    expect(org.isOk()).toBe(true);
    if (!org.isOk()) return;

    const invite = await createInvite.execute({
      organizationId: org.value.organization.id,
      competitionId: asCompetitionId("competition-1"),
      role: "player",
      invitedByActorId: organizer,
      redeemPolicy: "multi",
      maxRedemptions: 1,
    });
    expect(invite.isOk()).toBe(true);
    if (!invite.isOk()) return;

    const existingMember = await acceptInvite.execute({
      token: invite.value.token,
      actorId: organizer,
    });
    expect(existingMember.isOk()).toBe(true);
    if (!existingMember.isOk()) return;
    expect(existingMember.value.role).toBe("organizer");
    expect(existingMember.value.competitionRole).toBe("player");

    const storedAfterMember = await harness.invitations.findByTokenHash(
      harness.tokens.hashToken(invite.value.token),
    );
    expect(storedAfterMember?.redeemedCount).toBe(1);

    const firstRealRedeem = await acceptInvite.execute({
      token: invite.value.token,
      actorId: newcomer,
    });
    expect(unwrapErr(firstRealRedeem).code).toBe("organizations.invitation_exhausted");

    const storedAfterNewcomer = await harness.invitations.findByTokenHash(
      harness.tokens.hashToken(invite.value.token),
    );
    expect(storedAfterNewcomer?.redeemedCount).toBe(1);
  });

  it("never lets concurrent claims exceed maxRedemptions cupo", async () => {
    const harness = createOrgTestHarness();
    const createOrg = new CreateOrganizationUseCase(harness);
    const createInvite = new CreateInvitationUseCase(harness);
    const acceptInvite = new AcceptInvitationUseCase(harness);
    const organizer = harness.actor("org-owner");

    const org = await createOrg.execute({ timeZone: "UTC", name: "Club", actorId: organizer });
    expect(org.isOk()).toBe(true);
    if (!org.isOk()) return;

    const invite = await createInvite.execute({
      organizationId: org.value.organization.id,
      competitionId: asCompetitionId("competition-1"),
      role: "player",
      invitedByActorId: organizer,
      redeemPolicy: "multi",
      maxRedemptions: 2,
    });
    expect(invite.isOk()).toBe(true);
    if (!invite.isOk()) return;

    const contenders = ["racer-a", "racer-b", "racer-c"].map((id) => harness.actor(id));

    let entered = 0;
    let releaseAll: (() => void) | undefined;
    const barrier = new Promise<void>((resolve) => {
      releaseAll = resolve;
    });
    harness.invitations.beforeRedeem = async () => {
      entered += 1;
      if (entered === contenders.length) {
        releaseAll?.();
      }
      await barrier;
    };

    const results = await Promise.all(
      contenders.map((actorId) => acceptInvite.execute({ token: invite.value.token, actorId })),
    );

    const winners = results.filter((result) => result.isOk());
    const losers = results.filter((result) => !result.isOk());
    expect(winners).toHaveLength(2);
    expect(losers).toHaveLength(1);
    for (const loser of losers) {
      const loserError = unwrapErr(loser);
      expect(InvitationExhausted.is(loserError)).toBe(true);
      expect(loserError.code).toBe("organizations.invitation_exhausted");
    }

    const stored = await harness.invitations.findByTokenHash(
      harness.tokens.hashToken(invite.value.token),
    );
    expect(stored?.redeemedCount).toBe(2);
  });
});

describe("staff seats on invitations", () => {
  it("blocks new staff invitations and acceptances once the plan's seats are used", async () => {
    const harness = createOrgTestHarness();
    const createInvite = new CreateInvitationUseCase(harness);
    const acceptInvite = new AcceptInvitationUseCase(harness);
    const organizer = harness.actor("org-owner");
    const org = await new CreateOrganizationUseCase(harness).execute({
      timeZone: "UTC",
      name: "Club",
      actorId: organizer,
    });
    if (!org.isOk()) throw org.error;
    const organizationId = org.value.organization.id;
    const pending = await createInvite.execute({
      organizationId,
      role: "staff",
      invitedByActorId: organizer,
    });
    if (!pending.isOk()) throw pending.error;

    harness.setStaffSeatLimit(1);
    const blockedInvite = await createInvite.execute({
      organizationId,
      role: "staff",
      invitedByActorId: organizer,
    });
    const blockedAccept = await acceptInvite.execute({
      token: pending.value.token,
      actorId: harness.actor("staff-1"),
    });
    const memberInvite = await createInvite.execute({
      organizationId,
      role: "member",
      invitedByActorId: organizer,
    });

    expect(unwrapErr(blockedInvite).code).toBe("organizations.staff_limit_reached");
    expect(unwrapErr(blockedAccept).code).toBe("organizations.staff_limit_reached");
    expect(memberInvite.isOk()).toBe(true);

    harness.setStaffSeatLimit(2);
    const accepted = await acceptInvite.execute({
      token: pending.value.token,
      actorId: harness.actor("staff-1"),
    });
    expect(accepted.isOk() && accepted.value.role).toBe("staff");
  });
});

describe("staff seats held by competition staff", () => {
  async function freePlanWithCompetitionOnlyStaff() {
    const harness = createOrgTestHarness();
    const organizer = harness.actor("org-owner");
    const org = await new CreateOrganizationUseCase(harness).execute({
      timeZone: "UTC",
      name: "Club",
      actorId: organizer,
    });
    if (!org.isOk()) throw org.error;
    const organizationId = org.value.organization.id;
    const createInvite = new CreateInvitationUseCase(harness);
    const invite = async (role: string, competitionId?: string) => {
      const created = await createInvite.execute({
        organizationId,
        competitionId: competitionId ? asCompetitionId(competitionId) : undefined,
        role,
        invitedByActorId: organizer,
      });
      if (!created.isOk()) throw created.error;
      return created.value.token;
    };
    const pending = {
      organizationStaff: await invite("staff"),
      competitionStaff: await invite("staff", "competition-b"),
    };
    harness.addCompetitionStaff(organizationId, harness.actor("referee-a"));
    harness.setStaffSeatLimit(2);
    return {
      harness,
      organizer,
      organizationId,
      pending,
      createInvite,
      acceptInvite: new AcceptInvitationUseCase(harness),
    };
  }

  it("refuses a third person through every invitation path on a two-seat plan", async () => {
    const { harness, organizer, organizationId, pending, createInvite, acceptInvite } =
      await freePlanWithCompetitionOnlyStaff();

    const organizationInvite = await createInvite.execute({
      organizationId,
      role: "staff",
      invitedByActorId: organizer,
    });
    const organizationAccept = await acceptInvite.execute({
      token: pending.organizationStaff,
      actorId: harness.actor("newcomer-1"),
    });
    const competitionAccept = await acceptInvite.execute({
      token: pending.competitionStaff,
      actorId: harness.actor("newcomer-2"),
      requireCompetition: true,
    });

    for (const refused of [
      unwrapErr(organizationInvite),
      unwrapErr(organizationAccept),
      unwrapErr(competitionAccept),
    ]) {
      expect(refused).toMatchObject({
        code: "organizations.staff_limit_reached",
        max: 2,
      });
    }
    expect(await harness.memberships.findByActor(harness.actor("newcomer-1"))).toEqual([]);
  });

  it("issues a competition staff link on a full plan that only a seat holder can use", async () => {
    const { harness, organizer, organizationId, createInvite, acceptInvite } =
      await freePlanWithCompetitionOnlyStaff();
    // The link names no one, so whether it takes a seat is known only on acceptance.
    const issue = async () => {
      const created = await createInvite.execute({
        organizationId,
        competitionId: asCompetitionId("competition-c"),
        role: "staff",
        invitedByActorId: organizer,
      });
      if (!created.isOk()) throw created.error;
      return created.value.token;
    };

    const holder = await acceptInvite.execute({
      token: await issue(),
      actorId: harness.actor("referee-a"),
      requireCompetition: true,
    });
    const newcomer = await acceptInvite.execute({
      token: await issue(),
      actorId: harness.actor("newcomer-3"),
      requireCompetition: true,
    });

    expect(holder.isOk() && holder.value.competitionRole).toBe("staff");
    expect(unwrapErr(newcomer).code).toBe("organizations.staff_limit_reached");
  });

  it("counts a person who is organization staff and competition staff once", async () => {
    const { harness, organizer, organizationId, createInvite } =
      await freePlanWithCompetitionOnlyStaff();
    await harness.memberships.add({
      organizationId,
      actorId: harness.actor("referee-a"),
      role: "staff",
      createdAt: harness.clock.now(),
    });
    harness.setStaffSeatLimit(3);

    const invited = await createInvite.execute({
      organizationId,
      role: "staff",
      invitedByActorId: organizer,
    });

    expect(invited.isOk()).toBe(true);
  });

  it("rejects a staff invitation that expires while waiting on the staff-seat admission lock (#565)", async () => {
    const harness = createOrgTestHarness();
    harness.setStaffSeatLimit(2);
    const organizer = harness.actor("org-owner");
    const candidate = harness.actor("late-staff");
    const org = await new CreateOrganizationUseCase(harness).execute({
      timeZone: "UTC",
      name: "Club Lock Expiry",
      actorId: organizer,
    });
    if (!org.isOk()) throw org.error;

    const invite = await new CreateInvitationUseCase(harness).execute({
      organizationId: org.value.organization.id,
      role: "staff",
      invitedByActorId: organizer,
      expiresInMs: 1_000,
    });
    if (!invite.isOk()) throw invite.error;

    const acceptInvite = new AcceptInvitationUseCase({
      ...harness,
      staffSeatHolders: {
        ...harness.staffSeatHolders,
        async lockForAdmission(organizationId) {
          await harness.staffSeatHolders.lockForAdmission(organizationId);
          harness.clock.advanceMs(2_000);
        },
      },
    });

    const result = await acceptInvite.execute({ token: invite.value.token, actorId: candidate });

    expect(InvitationExpired.is(unwrapErr(result))).toBe(true);
    expect(await harness.memberships.findByActor(candidate)).toEqual([]);
  });

  it("keeps the persisted role consistent across initial acceptance and single-use replay (#565)", async () => {
    const harness = createOrgTestHarness();
    const organizer = harness.actor("org-owner");
    const existingMember = harness.actor("existing-member");
    const org = await new CreateOrganizationUseCase(harness).execute({
      timeZone: "UTC",
      name: "Club Replay Role",
      actorId: organizer,
    });
    if (!org.isOk()) throw org.error;

    await harness.memberships.add({
      organizationId: org.value.organization.id,
      actorId: existingMember,
      role: "member",
      createdAt: harness.clock.now(),
    });

    const staffInvite = await new CreateInvitationUseCase(harness).execute({
      organizationId: org.value.organization.id,
      role: "staff",
      invitedByActorId: organizer,
    });
    if (!staffInvite.isOk()) throw staffInvite.error;

    const acceptInvite = new AcceptInvitationUseCase(harness);
    const first = await acceptInvite.execute({
      token: staffInvite.value.token,
      actorId: existingMember,
    });
    const replay = await acceptInvite.execute({
      token: staffInvite.value.token,
      actorId: existingMember,
    });

    expect(first.isOk()).toBe(true);
    expect(replay.isOk()).toBe(true);
    if (!first.isOk() || !replay.isOk()) return;
    expect(first.value.role).toBe("member");
    expect(replay.value.role).toBe("member");
  });
});
