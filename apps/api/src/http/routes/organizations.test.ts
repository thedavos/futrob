import {
  createInvitationResponseSchema,
  createOrganizationResponseSchema,
  listOrganizationInvitationsResponseSchema,
} from "@futrob/api-contracts";
import { describe, expect, it } from "vite-plus/test";
import { asActorId, asOrganizationId } from "@futrob/shared-kernel";
import {
  buildApp,
  buildAppWithModules,
  serviceHeaders,
  stubFetch,
} from "@/http/http-app.harness.ts";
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
    expect(createdBody.organizationId).toBeTruthy();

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
});
