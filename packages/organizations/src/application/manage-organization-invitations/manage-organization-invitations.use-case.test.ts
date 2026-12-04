import { describe, expect, it } from "vite-plus/test";
import { unwrapErr, unwrapOk } from "@futrob/test-support";
import { asCompetitionId } from "@futrob/shared-kernel";
import type { InvitationStatus } from "../../domain/entities/organization-invitation.ts";
import { AcceptInvitationUseCase } from "../accept-invitation/accept-invitation.use-case.ts";
import { CreateInvitationUseCase } from "../create-invitation/create-invitation.use-case.ts";
import { CreateOrganizationUseCase } from "../create-organization/create-organization.use-case.ts";
import { createOrgTestHarness } from "../test-harness.ts";
import {
  ListOrganizationInvitationsUseCase,
  RevokeOrganizationInvitationUseCase,
} from "./manage-organization-invitations.use-case.ts";

const HOUR_MS = 60 * 60 * 1000;

async function setup() {
  const harness = createOrgTestHarness();
  harness.setStaffSeatLimit(null);
  const organizer = harness.actor("organizer");
  const org = unwrapOk(
    await new CreateOrganizationUseCase(harness).execute({
      timeZone: "UTC",
      name: "Club Invitaciones",
      actorId: organizer,
    }),
  );
  const organizationId = org.organization.id;
  const createInvite = new CreateInvitationUseCase(harness);
  const accept = new AcceptInvitationUseCase(harness);
  const list = new ListOrganizationInvitationsUseCase(harness);
  const revoke = new RevokeOrganizationInvitationUseCase(harness);

  async function invite(
    input: {
      role?: "staff" | "member";
      expiresInMs?: number;
      maxRedemptions?: number;
    } = {},
  ) {
    return unwrapOk(
      await createInvite.execute({
        organizationId,
        role: input.role ?? "member",
        invitedByActorId: organizer,
        expiresInMs: input.expiresInMs,
        ...(input.maxRedemptions === undefined
          ? {}
          : { redeemPolicy: "multi" as const, maxRedemptions: input.maxRedemptions }),
      }),
    );
  }

  async function idsWith(status: InvitationStatus) {
    const result = unwrapOk(await list.execute({ actorId: organizer, organizationId, status }));
    for (const invitation of result.invitations) expect(invitation.status).toBe(status);
    return result.invitations.map((invitation) => invitation.id);
  }

  /** An invitation issued by a second organization in the same store. */
  async function foreignInvite() {
    const otherOrganizer = harness.actor("other-organizer");
    const other = unwrapOk(
      await new CreateOrganizationUseCase(harness).execute({
        timeZone: "UTC",
        name: "Otro Club",
        actorId: otherOrganizer,
      }),
    );
    return unwrapOk(
      await createInvite.execute({
        organizationId: other.organization.id,
        role: "member",
        invitedByActorId: otherOrganizer,
      }),
    );
  }

  return {
    harness,
    foreignInvite,
    organizer,
    organizationId,
    createInvite,
    accept,
    list,
    revoke,
    invite,
    idsWith,
    revokeAs: (invitationId: string, actorId = organizer) =>
      revoke.execute({ actorId, organizationId, invitationId }),
  };
}

describe("ListOrganizationInvitationsUseCase", () => {
  it("puts each organization invitation in the bucket its status has right now, newest first", async () => {
    const world = await setup();
    const lapsed = await world.invite({ expiresInMs: HOUR_MS });
    world.harness.clock.advanceMs(1_000);
    const acceptedSingle = await world.invite();
    world.harness.clock.advanceMs(1_000);
    const exhaustedMulti = await world.invite({ maxRedemptions: 1 });
    world.harness.clock.advanceMs(1_000);
    const partiallyUsedMulti = await world.invite({ maxRedemptions: 2 });
    world.harness.clock.advanceMs(1_000);
    const revoked = await world.invite();
    world.harness.clock.advanceMs(1_000);
    const olderPending = await world.invite();
    world.harness.clock.advanceMs(1_000);
    const newerPending = await world.invite();
    const competitionInvite = unwrapOk(
      await world.createInvite.execute({
        organizationId: world.organizationId,
        competitionId: asCompetitionId("competition-1"),
        role: "player",
        invitedByActorId: world.organizer,
      }),
    );
    const foreign = await world.foreignInvite();

    unwrapOk(
      await world.accept.execute({
        token: acceptedSingle.token,
        actorId: world.harness.actor("a"),
      }),
    );
    unwrapOk(
      await world.accept.execute({
        token: exhaustedMulti.token,
        actorId: world.harness.actor("b"),
      }),
    );
    unwrapOk(
      await world.accept.execute({
        token: partiallyUsedMulti.token,
        actorId: world.harness.actor("c"),
      }),
    );
    unwrapOk(await world.revokeAs(revoked.invitationId));
    world.harness.clock.advanceMs(HOUR_MS);

    expect(await world.idsWith("pending")).toEqual([
      newerPending.invitationId,
      olderPending.invitationId,
      partiallyUsedMulti.invitationId,
    ]);
    expect(await world.idsWith("accepted")).toEqual([
      exhaustedMulti.invitationId,
      acceptedSingle.invitationId,
    ]);
    expect(await world.idsWith("expired")).toEqual([lapsed.invitationId]);
    expect(await world.idsWith("revoked")).toEqual([revoked.invitationId]);
    const everyId = [
      ...(await world.idsWith("pending")),
      ...(await world.idsWith("accepted")),
      ...(await world.idsWith("expired")),
      ...(await world.idsWith("revoked")),
    ];
    expect(everyId).not.toContain(competitionInvite.invitationId);
    expect(everyId).not.toContain(foreign.invitationId);
  });

  it("pages past the newest 100 so the oldest pending invitation can still be found and revoked", async () => {
    const world = await setup();
    const oldest = await world.invite();
    const newer = [];
    for (let index = 0; index < 100; index += 1) {
      world.harness.clock.advanceMs(1);
      newer.push(await world.invite());
    }
    const listPending = (after?: { createdAt: Date; id: string }) =>
      world.list.execute({
        actorId: world.organizer,
        organizationId: world.organizationId,
        status: "pending",
        ...(after ? { after } : {}),
      });

    const first = unwrapOk(await listPending());
    expect(first.invitations.map((invitation) => invitation.id)).toEqual(
      newer.map((invitation) => invitation.invitationId).reverse(),
    );
    expect(first.next).not.toBeNull();
    const second = unwrapOk(await listPending(first.next ?? undefined));
    expect(second.invitations.map((invitation) => invitation.id)).toEqual([oldest.invitationId]);
    expect(second.next).toBeNull();

    unwrapOk(await world.revokeAs(oldest.invitationId));
    expect(await world.idsWith("revoked")).toEqual([oldest.invitationId]);
  });

  it("refuses a member without organizations.invitations.manage and returns no invitations", async () => {
    const world = await setup();
    await world.invite();
    const member = world.harness.actor("plain-member");
    await world.harness.memberships.add({
      organizationId: world.organizationId,
      actorId: member,
      role: "member",
      createdAt: world.harness.clock.now(),
    });

    const listed = await world.list.execute({
      actorId: member,
      organizationId: world.organizationId,
      status: "pending",
    });

    expect(unwrapErr(listed)).toMatchObject({ code: "authorization.forbidden" });
  });
});

describe("RevokeOrganizationInvitationUseCase", () => {
  it("is idempotent: revoking twice succeeds and the invitation stays revoked once", async () => {
    const world = await setup();
    const invite = await world.invite();

    unwrapOk(await world.revokeAs(invite.invitationId));
    unwrapOk(await world.revokeAs(invite.invitationId));

    expect(await world.idsWith("revoked")).toEqual([invite.invitationId]);
    expect(await world.idsWith("pending")).toEqual([]);
  });

  it.each([
    { policy: "single", maxRedemptions: undefined },
    { policy: "multi", maxRedemptions: 3 },
  ])("a revoked $policy invitation can no longer be accepted", async ({ maxRedemptions }) => {
    const world = await setup();
    const invite = await world.invite({ maxRedemptions });
    if (maxRedemptions) {
      unwrapOk(
        await world.accept.execute({ token: invite.token, actorId: world.harness.actor("early") }),
      );
    }

    unwrapOk(await world.revokeAs(invite.invitationId));
    const late = await world.accept.execute({
      token: invite.token,
      actorId: world.harness.actor("late"),
    });

    expect(unwrapErr(late)).toMatchObject({ code: "organizations.invitation_revoked" });
    expect(await world.harness.memberships.findByActor(world.harness.actor("late"))).toEqual([]);
  });

  it("refuses to revoke an accepted, fully used or expired invitation", async () => {
    const world = await setup();
    const accepted = await world.invite();
    const fullyUsed = await world.invite({ maxRedemptions: 1 });
    const lapsed = await world.invite({ expiresInMs: HOUR_MS });
    unwrapOk(
      await world.accept.execute({ token: accepted.token, actorId: world.harness.actor("a") }),
    );
    unwrapOk(
      await world.accept.execute({ token: fullyUsed.token, actorId: world.harness.actor("b") }),
    );
    world.harness.clock.advanceMs(HOUR_MS);

    expect(unwrapErr(await world.revokeAs(accepted.invitationId))).toMatchObject({
      code: "organizations.invitation_already_decided",
      status: "accepted",
    });
    expect(unwrapErr(await world.revokeAs(fullyUsed.invitationId))).toMatchObject({
      code: "organizations.invitation_already_decided",
      status: "accepted",
    });
    expect(unwrapErr(await world.revokeAs(lapsed.invitationId))).toMatchObject({
      code: "organizations.invitation_already_decided",
      status: "expired",
    });
    expect(await world.idsWith("revoked")).toEqual([]);
  });

  it("answers from the winner when an acceptance takes the invitation during the revoke", async () => {
    const world = await setup();
    const invite = await world.invite();
    world.harness.invitations.beforeRevoke = async () => {
      world.harness.invitations.beforeRevoke = null;
      unwrapOk(
        await world.accept.execute({ token: invite.token, actorId: world.harness.actor("fast") }),
      );
    };

    const revoked = await world.revokeAs(invite.invitationId);

    expect(unwrapErr(revoked)).toMatchObject({
      code: "organizations.invitation_already_decided",
      status: "accepted",
    });
    expect(await world.idsWith("accepted")).toEqual([invite.invitationId]);
  });

  it("keeps a revocation that commits while a late acceptance judges the invitation expired", async () => {
    const world = await setup();
    const invite = await world.invite({ expiresInMs: HOUR_MS });
    world.harness.invitations.afterLock = async () => {
      world.harness.invitations.afterLock = null;
      unwrapOk(await world.revokeAs(invite.invitationId));
      world.harness.clock.advanceMs(2 * HOUR_MS);
    };

    const late = await world.accept.execute({
      token: invite.token,
      actorId: world.harness.actor("late"),
    });

    expect(late.isOk()).toBe(false);
    expect(await world.idsWith("revoked")).toEqual([invite.invitationId]);
    expect(await world.idsWith("expired")).toEqual([]);
  });

  it("hides unknown, foreign and competition invitations as not found", async () => {
    const world = await setup();
    const foreign = await world.foreignInvite();
    const competitionInvite = unwrapOk(
      await world.createInvite.execute({
        organizationId: world.organizationId,
        competitionId: asCompetitionId("competition-1"),
        role: "player",
        invitedByActorId: world.organizer,
      }),
    );

    for (const invitationId of ["missing", foreign.invitationId, competitionInvite.invitationId]) {
      expect(unwrapErr(await world.revokeAs(invitationId))).toMatchObject({
        code: "organizations.invitation_not_found",
      });
    }
    const accepted = await world.accept.execute({
      token: competitionInvite.token,
      actorId: world.harness.actor("player"),
    });
    expect(accepted.isOk()).toBe(true);
  });

  it("refuses a member without the permission and leaves the invitation pending", async () => {
    const world = await setup();
    const invite = await world.invite();
    const member = world.harness.actor("plain-member");
    await world.harness.memberships.add({
      organizationId: world.organizationId,
      actorId: member,
      role: "member",
      createdAt: world.harness.clock.now(),
    });

    expect(unwrapErr(await world.revokeAs(invite.invitationId, member))).toMatchObject({
      code: "authorization.forbidden",
    });
    expect(await world.idsWith("pending")).toEqual([invite.invitationId]);
  });
});
