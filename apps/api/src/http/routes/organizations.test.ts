import {
  createInvitationResponseSchema,
  createOrganizationResponseSchema,
  listOrganizationInvitationsResponseSchema,
  listOrganizationMembersResponseSchema,
  redeemInvitationResponseSchema,
} from "@futrob/api-contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import { asActorId, asOrganizationId } from "@futrob/shared-kernel";
import {
  buildApp,
  buildAppWithModules,
  onboardingCompetition,
  serviceHeaders,
  stubFetch,
} from "@/http/http-app.harness.ts";
import { expectMatchesOpenApi } from "@/http/contract/openapi-contract.ts";
import { createOrganizationCompetitionFixture } from "@/http/organization-competition.fixture.ts";
import { assignOrganizationPlanForTest } from "@/testing/organization-plan.fixture.ts";
import { parseResponse } from "@/http/parse-response.ts";

describe("apps/api http organizations", () => {
  it("organization resources do not complete onboarding implicitly", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-organizer";
    const staff = "actor-staff";

    const created = await app.request("/v1/organizations", {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({ name: "Liga Test", timeZone: "UTC" }),
    });
    expect(created.status).toBe(201);
    const createdBody = await parseResponse(createOrganizationResponseSchema, created);

    const mine = await app.request("/v1/organizations/mine", {
      headers: serviceHeaders(organizer),
    });
    expect(mine.status).toBe(200);
    expect(await mine.json()).toMatchObject({
      memberships: [
        {
          organizationId: createdBody.organizationId,
          organizationName: "Liga Test",
          role: "organizer",
        },
      ],
    });

    const destination = await app.request("/v1/organizations/post-auth-destination", {
      headers: serviceHeaders(organizer),
    });
    expect(destination.status).toBe(200);
    expect(await destination.json()).toMatchObject({
      destination: { kind: "onboarding" },
    });

    const invite = await app.request(
      `/v1/organizations/${createdBody.organizationId}/invitations`,
      {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ role: "staff" }),
      },
    );
    expect(invite.status).toBe(201);
    const inviteBody = await parseResponse(createInvitationResponseSchema, invite);

    const accepted = await app.request("/v1/organizations/invitations/accept", {
      method: "POST",
      headers: serviceHeaders(staff),
      body: JSON.stringify({ token: inviteBody.token }),
    });
    expect(accepted.status).toBe(200);
    expect(await accepted.json()).toMatchObject({
      organizationId: createdBody.organizationId,
      role: "staff",
    });

    const staffOnboarding = await app.request("/v1/identity/onboarding", {
      headers: serviceHeaders(staff),
    });
    expect(await staffOnboarding.json()).toMatchObject({
      completed: false,
      path: null,
    });
  });

  it("organization invitations: a multi redeemPolicy invitation admits up to maxRedemptions distinct actors", async () => {
    const { app, modules } = buildAppWithModules(stubFetch);
    const organizer = "actor-multi-organizer";

    const created = await app.request("/v1/organizations", {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({ name: "Liga Multi", timeZone: "UTC" }),
    });
    expect(created.status).toBe(201);
    const { organizationId } = await parseResponse(createOrganizationResponseSchema, created);
    // Three staff seats exceed the free plan (ADR-0025).
    await assignOrganizationPlanForTest(modules, {
      organizationId: asOrganizationId(organizationId),
      actorId: asActorId(organizer),
    });

    const invite = await app.request(`/v1/organizations/${organizationId}/invitations`, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({ role: "staff", redeemPolicy: "multi", maxRedemptions: 2 }),
    });
    expect(invite.status).toBe(201);
    const inviteBody = await parseResponse(createInvitationResponseSchema, invite);
    expect(inviteBody).toMatchObject({ redeemPolicy: "multi", maxRedemptions: 2 });

    const acceptAs = (actorId: string) =>
      app.request("/v1/organizations/invitations/accept", {
        method: "POST",
        headers: serviceHeaders(actorId),
        body: JSON.stringify({ token: inviteBody.token }),
      });

    const first = await acceptAs("actor-multi-staff-1");
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ organizationId, role: "staff" });

    const second = await acceptAs("actor-multi-staff-2");
    expect(second.status).toBe(200);
    expect(await second.json()).toMatchObject({ organizationId, role: "staff" });

    const third = await acceptAs("actor-multi-staff-3");
    expect(third.status).toBe(409);
    expect(await third.json()).toMatchObject({ code: "organizations.invitation_exhausted" });

    const firstAgain = await acceptAs("actor-multi-staff-1");
    expect(firstAgain.status).toBe(200);
    expect(await firstAgain.json()).toMatchObject({ organizationId, role: "staff" });
  });

  it("organization invitations: organizers list them by status and revoke pending ones", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-invites-organizer";
    const member = "actor-invites-member";
    const createOrg = async (actorId: string, name: string) => {
      const res = await app.request("/v1/organizations", {
        method: "POST",
        headers: serviceHeaders(actorId),
        body: JSON.stringify({ name, timeZone: "UTC" }),
      });
      expect(res.status).toBe(201);
      return (await parseResponse(createOrganizationResponseSchema, res)).organizationId;
    };
    const invite = async (actorId: string, orgId: string, body: object) => {
      const res = await app.request(`/v1/organizations/${orgId}/invitations`, {
        method: "POST",
        headers: serviceHeaders(actorId),
        body: JSON.stringify({ role: "member", ...body }),
      });
      expect(res.status).toBe(201);
      return parseResponse(createInvitationResponseSchema, res);
    };
    const accept = (actorId: string, token: string) =>
      app.request("/v1/organizations/invitations/accept", {
        method: "POST",
        headers: serviceHeaders(actorId),
        body: JSON.stringify({ token }),
      });
    const list = (actorId: string, orgId: string, status: string) =>
      app.request(`/v1/organizations/${orgId}/invitations?status=${status}`, {
        headers: serviceHeaders(actorId),
      });
    const listIds = async (status: string) => {
      const res = await list(organizer, organizationId, status);
      expect(res.status).toBe(200);
      const body = await parseResponse(listOrganizationInvitationsResponseSchema, res);
      // Same-millisecond `createdAt` leaves newest-first order undefined here.
      return body.invitations.map((invitation) => invitation.id).sort();
    };
    const revoke = (actorId: string, orgId: string, invitationId: string) =>
      app.request(`/v1/organizations/${orgId}/invitations/${invitationId}`, {
        method: "DELETE",
        headers: serviceHeaders(actorId),
      });

    const organizationId = await createOrg(organizer, "Liga Invitaciones");
    const accepted = await invite(organizer, organizationId, {});
    const single = await invite(organizer, organizationId, { email: "member@example.test" });
    const missingContact = await accept(member, single.token);
    expect(await missingContact.json()).toMatchObject({ code: "organizations.invitation_invalid" });
    const multi = await invite(organizer, organizationId, {
      redeemPolicy: "multi",
      maxRedemptions: 2,
    });
    expect((await accept(member, accepted.token)).status).toBe(200);

    const pending = await list(organizer, organizationId, "pending");
    expect(pending.status).toBe(200);
    const pendingBody = await pending.json();
    expect(listOrganizationInvitationsResponseSchema.parse(pendingBody).invitations).toHaveLength(
      2,
    );
    expect(pendingBody).toEqual({
      nextCursor: null,
      invitations: expect.arrayContaining([
        expect.objectContaining({
          id: multi.invitationId,
          status: "pending",
          redeemPolicy: "multi",
          maxRedemptions: 2,
          redeemedCount: 0,
        }),
        expect.objectContaining({ id: single.invitationId, status: "pending" }),
      ]),
    });
    expect(JSON.stringify(pendingBody)).not.toMatch(/token/i);
    expect(await listIds("accepted")).toEqual([accepted.invitationId]);

    const memberList = await list(member, organizationId, "pending");
    expect(memberList.status).toBe(403);
    expect(await memberList.json()).not.toHaveProperty("invitations");
    expect((await revoke(member, organizationId, single.invitationId)).status).toBe(403);
    expect(await listIds("pending")).toContain(single.invitationId);

    expect((await revoke(organizer, organizationId, single.invitationId)).status).toBe(204);
    expect((await revoke(organizer, organizationId, single.invitationId)).status).toBe(204);
    expect((await revoke(organizer, organizationId, multi.invitationId)).status).toBe(204);
    expect(await listIds("revoked")).toEqual([multi.invitationId, single.invitationId].sort());
    expect(await listIds("pending")).toEqual([]);
    for (const token of [single.token, multi.token]) {
      const late = await accept("actor-invites-late", token);
      expect(late.status).toBe(400);
      expect(await late.json()).toMatchObject({ code: "organizations.invitation_revoked" });
    }

    const decided = await revoke(organizer, organizationId, accepted.invitationId);
    expect(decided.status).toBe(409);
    expect(await decided.json()).toMatchObject({
      code: "organizations.invitation_already_decided",
    });

    const otherOrganizationId = await createOrg("actor-invites-other", "Liga Ajena");
    const foreign = await invite("actor-invites-other", otherOrganizationId, {});
    for (const invitationId of ["missing-invitation", foreign.invitationId]) {
      const missing = await revoke(organizer, organizationId, invitationId);
      expect(missing.status).toBe(404);
      expect(await missing.json()).toMatchObject({ code: "organizations.invitation_not_found" });
    }
    expect((await list(organizer, organizationId, "open")).status).toBe(400);
  });

  it("organization invitations: a cursor pages past the first 100 and malformed cursors are refused", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-invites-pager";
    const created = await app.request("/v1/organizations", {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({ name: "Liga Paginada", timeZone: "UTC" }),
    });
    const { organizationId } = await parseResponse(createOrganizationResponseSchema, created);
    const issued: string[] = [];
    for (let index = 0; index < 101; index += 1) {
      const res = await app.request(`/v1/organizations/${organizationId}/invitations`, {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ role: "member" }),
      });
      issued.push((await parseResponse(createInvitationResponseSchema, res)).invitationId);
    }
    const list = (query: string) =>
      app.request(`/v1/organizations/${organizationId}/invitations?${query}`, {
        headers: serviceHeaders(organizer),
      });

    const firstPage = await parseResponse(
      listOrganizationInvitationsResponseSchema,
      await list("status=pending"),
    );
    expect(firstPage.invitations).toHaveLength(100);
    expect(firstPage.nextCursor).toEqual(expect.any(String));
    const cursor = encodeURIComponent(firstPage.nextCursor ?? "");
    const secondPage = await parseResponse(
      listOrganizationInvitationsResponseSchema,
      await list(`status=pending&cursor=${cursor}`),
    );
    expect(secondPage.invitations).toHaveLength(1);
    expect(secondPage.nextCursor).toBeNull();
    expect(
      [...firstPage.invitations, ...secondPage.invitations]
        .map((invitation) => invitation.id)
        .sort(),
    ).toEqual([...issued].sort());

    for (const query of ["status=pending&cursor=not-a-cursor", `status=revoked&cursor=${cursor}`]) {
      const refused = await list(query);
      expect(refused.status).toBe(400);
      expect(await refused.json()).toMatchObject({ code: "api.validation_error" });
    }
  });

  it("organizations: checks and enforces globally unique normalized names", async () => {
    const app = buildApp(stubFetch);
    const firstActor = "actor-name-owner";

    const initiallyAvailable = await app.request("/v1/organizations/name-availability", {
      method: "POST",
      headers: serviceHeaders(firstActor),
      body: JSON.stringify({ name: "Liga Global", timeZone: "UTC" }),
    });
    expect(await initiallyAvailable.json()).toEqual({ available: true });

    const created = await app.request("/v1/organizations", {
      method: "POST",
      headers: serviceHeaders(firstActor),
      body: JSON.stringify({ name: "Liga  Global", timeZone: "UTC" }),
    });
    expect(created.status).toBe(201);

    const unavailable = await app.request("/v1/organizations/name-availability", {
      method: "POST",
      headers: serviceHeaders("actor-name-contender"),
      body: JSON.stringify({ name: "  LIGA GLOBAL  ", timeZone: "UTC" }),
    });
    expect(await unavailable.json()).toEqual({ available: false });

    const duplicate = await app.request("/v1/organizations", {
      method: "POST",
      headers: serviceHeaders("actor-name-contender"),
      body: JSON.stringify({ name: "liga global", timeZone: "UTC" }),
    });
    expect(duplicate.status).toBe(409);
    expect(await duplicate.json()).toMatchObject({ code: "organizations.name_conflict" });
  });

  it("organizations routes reject missing service auth", async () => {
    const app = buildApp(stubFetch);

    const res = await app.request("/v1/organizations/mine");

    expect(res.status).toBe(401);
  });

  it("rejects an invalid JSON body with the ApiError validation envelope", async () => {
    const app = buildApp(stubFetch);

    const missingFields = await app.request("/v1/organizations", {
      method: "POST",
      headers: serviceHeaders("actor-validation"),
      body: JSON.stringify({}),
    });
    expect(missingFields.status).toBe(400);
    expect(await missingFields.json()).toMatchObject({
      code: "api.validation_error",
      messageKey: "errors.api.validation_error",
      details: { issues: expect.any(Array) },
    });

    const malformed = await app.request("/v1/organizations", {
      method: "POST",
      headers: serviceHeaders("actor-validation"),
      body: "{",
    });
    expect(malformed.status).toBe(400);
    const malformedBody = await malformed.json();
    expect(malformedBody).toMatchObject({
      code: "api.validation_error",
      messageKey: "errors.api.validation_error",
    });
    expect(malformedBody).toHaveProperty("requestId");
    expect(JSON.stringify(malformedBody)).not.toContain("Malformed JSON in request body");
  });

  it("does not validate the body of an unauthenticated request", async () => {
    const app = buildApp(stubFetch);

    const res = await app.request("/v1/organizations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });

    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ code: "api.unauthorized" });
  });

  it("unified POST /v1/invitations/accept redeems organization staff and member links without duplicating memberships (#565)", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-unified-organizer";
    const staffActor = "actor-unified-staff";
    const memberActor = "actor-unified-member";

    const created = await app.request("/v1/organizations", {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({ name: "Liga Unificada", timeZone: "UTC" }),
    });
    expect(created.status).toBe(201);
    const { organizationId } = await parseResponse(createOrganizationResponseSchema, created);

    // Before redemption, the invited user cannot read organization members.
    const beforeMembers = await app.request(`/v1/organizations/${organizationId}/members`, {
      headers: serviceHeaders(staffActor),
    });
    expect(beforeMembers.status).toBe(403);

    // Staff invitation (single-use)
    const staffInvite = await parseResponse(
      createInvitationResponseSchema,
      await app.request(`/v1/organizations/${organizationId}/invitations`, {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ role: "staff" }),
      }),
    );

    const redeemedStaff = await app.request("/v1/invitations/accept", {
      method: "POST",
      headers: serviceHeaders(staffActor),
      body: JSON.stringify({ token: staffInvite.token }),
    });
    expect(redeemedStaff.status).toBe(200);
    await expectMatchesOpenApi(redeemedStaff.clone(), "post", "/invitations/accept");
    expect(await parseResponse(redeemInvitationResponseSchema, redeemedStaff)).toEqual({
      organizationId,
      organizationName: "Liga Unificada",
      role: "staff",
      competitionId: null,
      competitionName: null,
      competitionRole: null,
      destination: { kind: "organization", organizationId },
    });

    // Repeat acceptance by the same actor is idempotent and creates no duplicates.
    const redeemedStaffAgain = await app.request("/v1/invitations/accept", {
      method: "POST",
      headers: serviceHeaders(staffActor),
      body: JSON.stringify({ token: staffInvite.token }),
    });
    expect(redeemedStaffAgain.status).toBe(200);
    expect(await parseResponse(redeemInvitationResponseSchema, redeemedStaffAgain)).toEqual({
      organizationId,
      organizationName: "Liga Unificada",
      role: "staff",
      competitionId: null,
      competitionName: null,
      competitionRole: null,
      destination: { kind: "organization", organizationId },
    });

    // Another actor trying the consumed single-use token gets 409.
    const stolenStaff = await app.request("/v1/invitations/accept", {
      method: "POST",
      headers: serviceHeaders(memberActor),
      body: JSON.stringify({ token: staffInvite.token }),
    });
    expect(stolenStaff.status).toBe(409);
    expect(await stolenStaff.json()).toMatchObject({ code: "organizations.invitation_invalid" });

    // Staff can now read organization members and sees organizer + staff (no duplicate).
    const afterMembers = await app.request(`/v1/organizations/${organizationId}/members`, {
      headers: serviceHeaders(staffActor),
    });
    expect(afterMembers.status).toBe(200);
    const directory = await parseResponse(listOrganizationMembersResponseSchema, afterMembers);
    expect(directory.members.map((m) => [m.actorId, m.role]).sort()).toEqual([
      [organizer, "organizer"],
      [staffActor, "staff"],
    ]);

    // Member invitation (multi-use)
    const memberInvite = await parseResponse(
      createInvitationResponseSchema,
      await app.request(`/v1/organizations/${organizationId}/invitations`, {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ role: "member", redeemPolicy: "multi", maxRedemptions: 1 }),
      }),
    );

    const redeemedMember = await app.request("/v1/invitations/accept", {
      method: "POST",
      headers: serviceHeaders(memberActor),
      body: JSON.stringify({ token: memberInvite.token }),
    });
    expect(redeemedMember.status).toBe(200);
    expect(await parseResponse(redeemInvitationResponseSchema, redeemedMember)).toEqual({
      organizationId,
      organizationName: "Liga Unificada",
      role: "member",
      competitionId: null,
      competitionName: null,
      competitionRole: null,
      destination: { kind: "organization", organizationId },
    });

    // Multi-use replay by same actor succeeds; another actor hits 409 exhausted.
    const memberReplay = await app.request("/v1/invitations/accept", {
      method: "POST",
      headers: serviceHeaders(memberActor),
      body: JSON.stringify({ token: memberInvite.token }),
    });
    expect(memberReplay.status).toBe(200);

    const memberExhausted = await app.request("/v1/invitations/accept", {
      method: "POST",
      headers: serviceHeaders("actor-unified-extra"),
      body: JSON.stringify({ token: memberInvite.token }),
    });
    expect(memberExhausted.status).toBe(409);
    expect(await memberExhausted.json()).toMatchObject({
      code: "organizations.invitation_exhausted",
    });
  });

  it("unified POST /v1/invitations/accept redeems competition links and maps revoked, expired, and missing-competition errors (#565)", async () => {
    const { app, modules } = buildAppWithModules(stubFetch);
    const organizer = "actor-unified-comp-organizer";
    const player = "actor-unified-comp-player";

    const { organizationId, competition } = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        name: "Liga Mixta",
        competition: onboardingCompetition,
        gameAccount: null,
      }),
    });
    const competitionId = competition.competition.id;

    const compInvite = await parseResponse(
      createInvitationResponseSchema,
      await app.request(
        `/v1/organizations/${organizationId}/competitions/${competitionId}/invitations`,
        {
          method: "POST",
          headers: serviceHeaders(organizer),
          body: JSON.stringify({ role: "captain" }),
        },
      ),
    );

    // Missing competition does not consume the invitation.
    vi.spyOn(modules.competitions.getDraft, "execute").mockResolvedValueOnce(null);
    const missingComp = await app.request("/v1/invitations/accept", {
      method: "POST",
      headers: serviceHeaders(player),
      body: JSON.stringify({ token: compInvite.token }),
    });
    expect(missingComp.status).toBe(404);
    expect(await missingComp.json()).toMatchObject({ code: "competitions.not_found" });

    // Retrying once the competition exists succeeds and routes to the competition.
    const redeemedComp = await app.request("/v1/invitations/accept", {
      method: "POST",
      headers: serviceHeaders(player),
      body: JSON.stringify({ token: compInvite.token }),
    });
    expect(redeemedComp.status).toBe(200);
    await expectMatchesOpenApi(redeemedComp.clone(), "post", "/invitations/accept");
    expect(await parseResponse(redeemInvitationResponseSchema, redeemedComp)).toEqual({
      organizationId,
      organizationName: "Liga Mixta",
      role: "member",
      competitionId,
      competitionName: "Copa Inicial",
      competitionRole: "captain",
      destination: { kind: "competition", organizationId, competitionId },
    });

    // Revoked organization invitation returns 400.
    const revokedInvite = await parseResponse(
      createInvitationResponseSchema,
      await app.request(`/v1/organizations/${organizationId}/invitations`, {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ role: "staff" }),
      }),
    );
    const revokeRes = await app.request(
      `/v1/organizations/${organizationId}/invitations/${revokedInvite.invitationId}`,
      { method: "DELETE", headers: serviceHeaders(organizer) },
    );
    expect(revokeRes.status).toBe(204);
    const revokedAttempt = await app.request("/v1/invitations/accept", {
      method: "POST",
      headers: serviceHeaders("actor-late-staff"),
      body: JSON.stringify({ token: revokedInvite.token }),
    });
    expect(revokedAttempt.status).toBe(400);
    expect(await revokedAttempt.json()).toMatchObject({ code: "organizations.invitation_revoked" });

    // Expired organization invitation returns 400.
    const expiringInvite = await parseResponse(
      createInvitationResponseSchema,
      await app.request(`/v1/organizations/${organizationId}/invitations`, {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ role: "member", expiresInMs: 1_000 }),
      }),
    );
    const storedExpired = await modules.organizations.repositories.invitations.findById(
      asOrganizationId(organizationId),
      expiringInvite.invitationId,
    );
    expect(storedExpired).not.toBeNull();
    await modules.organizations.repositories.invitations.expirePending(
      asOrganizationId(organizationId),
      expiringInvite.invitationId,
      new Date(Date.parse(expiringInvite.expiresAt) + 1),
    );
    const expiredAttempt = await app.request("/v1/invitations/accept", {
      method: "POST",
      headers: serviceHeaders("actor-expired-member"),
      body: JSON.stringify({ token: expiringInvite.token }),
    });
    expect(expiredAttempt.status).toBe(400);
    expect(await expiredAttempt.json()).toMatchObject({ code: "organizations.invitation_expired" });

    // Staff invitation fails with 402 when the Free plan's last staff seat is already taken.
    const staffInviteA = await parseResponse(
      createInvitationResponseSchema,
      await app.request(`/v1/organizations/${organizationId}/invitations`, {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ role: "staff" }),
      }),
    );
    const staffInviteB = await parseResponse(
      createInvitationResponseSchema,
      await app.request(`/v1/organizations/${organizationId}/invitations`, {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ role: "staff" }),
      }),
    );
    const staffWinner = await app.request("/v1/invitations/accept", {
      method: "POST",
      headers: serviceHeaders("actor-seat-winner"),
      body: JSON.stringify({ token: staffInviteA.token }),
    });
    expect(staffWinner.status).toBe(200);
    const staffBlocked = await app.request("/v1/invitations/accept", {
      method: "POST",
      headers: serviceHeaders("actor-seat-blocked"),
      body: JSON.stringify({ token: staffInviteB.token }),
    });
    expect(staffBlocked.status).toBe(402);
    expect(await staffBlocked.json()).toMatchObject({
      code: "organizations.staff_limit_reached",
    });

    // Unknown token returns 404.
    const notFound = await app.request("/v1/invitations/accept", {
      method: "POST",
      headers: serviceHeaders(player),
      body: JSON.stringify({ token: "unknown-token" }),
    });
    expect(notFound.status).toBe(404);
    expect(await notFound.json()).toMatchObject({ code: "organizations.invitation_not_found" });

    // Unauthenticated returns 401.
    const unauth = await app.request("/v1/invitations/accept", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: compInvite.token }),
    });
    expect(unauth.status).toBe(401);
  });

  it("previews invitation scopes read-only and returns persisted roles when accepting a second invite (#565)", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-preview-role-organizer";
    const member = "actor-preview-role-member";

    const { organizationId, competition } = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        name: "Liga Consistencia",
        competition: onboardingCompetition,
        gameAccount: null,
      }),
    });
    const competitionId = competition.competition.id;

    // Preview an organization staff invite without consuming it.
    const orgStaffInvite = await parseResponse(
      createInvitationResponseSchema,
      await app.request(`/v1/organizations/${organizationId}/invitations`, {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ role: "staff" }),
      }),
    );
    const orgPreview = await app.request("/v1/invitations/preview", {
      method: "POST",
      headers: serviceHeaders(member),
      body: JSON.stringify({ token: orgStaffInvite.token }),
    });
    expect(orgPreview.status).toBe(200);
    await expectMatchesOpenApi(orgPreview.clone(), "post", "/invitations/preview");
    expect(await orgPreview.json()).toMatchObject({
      kind: "organization",
      organizationId,
      organizationName: "Liga Consistencia",
      role: "staff",
    });

    // Join the competition first as player (which also adds org membership as member).
    const playerInvite = await parseResponse(
      createInvitationResponseSchema,
      await app.request(
        `/v1/organizations/${organizationId}/competitions/${competitionId}/invitations`,
        {
          method: "POST",
          headers: serviceHeaders(organizer),
          body: JSON.stringify({ role: "player" }),
        },
      ),
    );
    const compPreview = await app.request("/v1/invitations/preview", {
      method: "POST",
      headers: serviceHeaders(member),
      body: JSON.stringify({ token: playerInvite.token }),
    });
    expect(compPreview.status).toBe(200);
    await expectMatchesOpenApi(compPreview.clone(), "post", "/invitations/preview");
    expect(await compPreview.json()).toMatchObject({
      kind: "competition",
      organizationId,
      competitionId,
      competitionName: "Copa Inicial",
      competitionRole: "player",
    });

    expect(
      (
        await app.request("/v1/invitations/accept", {
          method: "POST",
          headers: serviceHeaders(member),
          body: JSON.stringify({ token: playerInvite.token }),
        })
      ).status,
    ).toBe(200);

    // Accepting a captain invitation as an existing player reports the persisted player role.
    const captainInvite = await parseResponse(
      createInvitationResponseSchema,
      await app.request(
        `/v1/organizations/${organizationId}/competitions/${competitionId}/invitations`,
        {
          method: "POST",
          headers: serviceHeaders(organizer),
          body: JSON.stringify({ role: "captain" }),
        },
      ),
    );
    const secondComp = await app.request("/v1/invitations/accept", {
      method: "POST",
      headers: serviceHeaders(member),
      body: JSON.stringify({ token: captainInvite.token }),
    });
    expect(secondComp.status).toBe(200);
    expect(await parseResponse(redeemInvitationResponseSchema, secondComp)).toMatchObject({
      role: "member",
      competitionRole: "player",
      destination: { kind: "competition", organizationId, competitionId },
    });

    // Accepting an organization staff invitation as an existing member reports member on both first and replay.
    const firstStaff = await app.request("/v1/invitations/accept", {
      method: "POST",
      headers: serviceHeaders(member),
      body: JSON.stringify({ token: orgStaffInvite.token }),
    });
    const replayStaff = await app.request("/v1/invitations/accept", {
      method: "POST",
      headers: serviceHeaders(member),
      body: JSON.stringify({ token: orgStaffInvite.token }),
    });
    expect([firstStaff.status, replayStaff.status]).toEqual([200, 200]);
    expect(await parseResponse(redeemInvitationResponseSchema, firstStaff)).toMatchObject({
      role: "member",
      destination: { kind: "organization", organizationId },
    });
    expect(await parseResponse(redeemInvitationResponseSchema, replayStaff)).toMatchObject({
      role: "member",
      destination: { kind: "organization", organizationId },
    });
  });
});
