import { asCompetitionId } from "@futrob/shared-kernel";
import { unwrapErr } from "@futrob/test-support";
import { describe, expect, it } from "vite-plus/test";
import { INVITATION_STATUS } from "../../domain/entities/organization-invitation.ts";
import {
  InvitationExhausted,
  InvitationExpired,
  InvitationInvalid,
  InvitationNotFound,
  InvitationRevoked,
} from "../../domain/errors/invitation.errors.ts";
import { CreateInvitationUseCase } from "../create-invitation/create-invitation.use-case.ts";
import { CreateOrganizationUseCase } from "../create-organization/create-organization.use-case.ts";
import { createOrgTestHarness } from "../test-harness.ts";
import { InspectInvitationUseCase } from "./inspect-invitation.use-case.ts";

describe("InspectInvitationUseCase", () => {
  it.each(["staff", "member"] as const)(
    "resolves an organization %s invitation without mutating state",
    async (role) => {
      const harness = createOrgTestHarness();
      const organizer = harness.actor("organizer");
      const invited = harness.actor("invited");
      const organization = await new CreateOrganizationUseCase(harness).execute({
        timeZone: "UTC",
        name: "Liga Norte",
        actorId: organizer,
      });
      if (!organization.isOk()) throw organization.error;

      const invitation = await new CreateInvitationUseCase(harness).execute({
        organizationId: organization.value.organization.id,
        role,
        invitedByActorId: organizer,
      });
      if (!invitation.isOk()) throw invitation.error;

      const tokenHash = harness.tokens.hashToken(invitation.value.token);
      const before = await harness.invitations.findByTokenHash(tokenHash);
      const result = await new InspectInvitationUseCase(harness).execute({
        token: ` ${invitation.value.token} `,
        actorId: invited,
      });

      expect(result.isOk()).toBe(true);
      if (!result.isOk()) return;
      expect(result.value).toEqual({
        kind: "organization",
        organizationId: organization.value.organization.id,
        organizationName: "Liga Norte",
        role,
        expiresAt: invitation.value.expiresAt,
      });
      expect(await harness.invitations.findByTokenHash(tokenHash)).toEqual(before);
      expect(await harness.memberships.findByActor(invited)).toEqual([]);
    },
  );

  it("resolves a competition invitation without mutating state", async () => {
    const harness = createOrgTestHarness();
    const organizer = harness.actor("organizer");
    const invited = harness.actor("invited");
    const organization = await new CreateOrganizationUseCase(harness).execute({
      timeZone: "UTC",
      name: "Liga Sur",
      actorId: organizer,
    });
    if (!organization.isOk()) throw organization.error;

    const invitation = await new CreateInvitationUseCase(harness).execute({
      organizationId: organization.value.organization.id,
      competitionId: asCompetitionId("competition-1"),
      role: "captain",
      invitedByActorId: organizer,
    });
    if (!invitation.isOk()) throw invitation.error;

    const result = await new InspectInvitationUseCase(harness).execute({
      token: invitation.value.token,
      actorId: invited,
    });

    expect(result.isOk()).toBe(true);
    if (!result.isOk()) return;
    expect(result.value).toEqual({
      kind: "competition",
      organizationId: organization.value.organization.id,
      organizationName: "Liga Sur",
      competitionId: "competition-1",
      competitionRole: "captain",
      expiresAt: invitation.value.expiresAt,
    });
  });

  it("rejects missing, revoked, expired, exhausted, and wrong-recipient invitations", async () => {
    const harness = createOrgTestHarness();
    const organizer = harness.actor("organizer");
    const target = harness.actor("target");
    const other = harness.actor("other");
    const organization = await new CreateOrganizationUseCase(harness).execute({
      timeZone: "UTC",
      name: "Liga",
      actorId: organizer,
    });
    if (!organization.isOk()) throw organization.error;
    const orgId = organization.value.organization.id;

    const inspect = new InspectInvitationUseCase({
      ...harness,
      verifiedEmail: async (id) => (id === target ? "target@example.test" : "other@example.test"),
    });

    expect(
      InvitationNotFound.is(unwrapErr(await inspect.execute({ token: "missing", actorId: other }))),
    ).toBe(true);

    const directed = await new CreateInvitationUseCase(harness).execute({
      organizationId: orgId,
      role: "staff",
      email: "target@example.test",
      invitedByActorId: organizer,
    });
    if (!directed.isOk()) throw directed.error;
    expect(
      InvitationInvalid.is(
        unwrapErr(await inspect.execute({ token: directed.value.token, actorId: other })),
      ),
    ).toBe(true);
    expect((await inspect.execute({ token: directed.value.token, actorId: target })).isOk()).toBe(
      true,
    );

    const revoked = await new CreateInvitationUseCase(harness).execute({
      organizationId: orgId,
      role: "member",
      invitedByActorId: organizer,
    });
    if (!revoked.isOk()) throw revoked.error;
    const revokedHash = harness.tokens.hashToken(revoked.value.token);
    const revokedRow = (await harness.invitations.findByTokenHash(revokedHash))!;
    harness.invitations.byHash.set(revokedHash, {
      ...revokedRow,
      status: INVITATION_STATUS.revoked,
    });
    expect(
      InvitationRevoked.is(
        unwrapErr(await inspect.execute({ token: revoked.value.token, actorId: other })),
      ),
    ).toBe(true);

    const multi = await new CreateInvitationUseCase(harness).execute({
      organizationId: orgId,
      role: "member",
      invitedByActorId: organizer,
      redeemPolicy: "multi",
      maxRedemptions: 1,
    });
    if (!multi.isOk()) throw multi.error;
    const multiHash = harness.tokens.hashToken(multi.value.token);
    await harness.invitations.claimRedemption(multiHash, target, harness.clock.now());
    expect(
      InvitationExhausted.is(
        unwrapErr(await inspect.execute({ token: multi.value.token, actorId: other })),
      ),
    ).toBe(true);
    expect((await inspect.execute({ token: multi.value.token, actorId: target })).isOk()).toBe(
      true,
    );

    harness.clock.advanceMs(8 * 24 * 60 * 60 * 1_000);
    expect(
      InvitationExpired.is(
        unwrapErr(await inspect.execute({ token: directed.value.token, actorId: target })),
      ),
    ).toBe(true);
  });
});
