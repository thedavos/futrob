import {
  accessGrantSchema,
  competitionDraftSchema,
  createInvitationResponseSchema,
  createOrganizationResponseSchema,
  effectiveAccessBatchResponseSchema,
  listAccessGrantsResponseSchema,
  listOrganizationAuditResponseSchema,
  organizationRoleAssignmentSchema,
} from "@futrob/api-contracts";
import { describe, expect, it } from "vite-plus/test";
import { asActorId, asOrganizationId } from "@futrob/shared-kernel";
import {
  buildApp,
  buildAppWithModules,
  onboardingCompetition,
  serviceHeaders,
  stubFetch,
} from "@/http/http-app.harness.ts";
import { assignOrganizationPlanForTest } from "@/testing/organization-plan.fixture.ts";
import { parseResponse } from "@/http/parse-response.ts";

describe("apps/api http authorization", () => {
  it("authorization: resolves grants without crossing tenant scopes", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-auth-organizer";
    const member = "actor-auth-member";
    const otherOrganizer = "actor-auth-other-organizer";

    const created = await app.request("/api/v1/organizations", {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({ name: "Authorization Org", timeZone: "UTC" }),
    });
    const { organizationId } = await parseResponse(createOrganizationResponseSchema, created);
    const invitation = await app.request(`/api/v1/organizations/${organizationId}/invitations`, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({ role: "member" }),
    });
    const { token } = await parseResponse(createInvitationResponseSchema, invitation);
    await app.request("/api/v1/organizations/invitations/accept", {
      method: "POST",
      headers: serviceHeaders(member),
      body: JSON.stringify({ token }),
    });

    const denied = await app.request(
      `/api/v1/authorization/effective-access?organizationId=${organizationId}&permissions=organizations.update`,
      { headers: serviceHeaders(member) },
    );
    expect(await denied.json()).toMatchObject({
      permissions: [{ permission: "organizations.update", allowed: false }],
    });

    const granted = await app.request("/api/v1/authorization/grants", {
      method: "PUT",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        targetActorId: member,
        organizationId,
        permission: "organizations.update",
        effect: "allow",
        scopeType: "organization",
        scopeId: organizationId,
      }),
    });
    expect(granted.status).toBe(200);
    const grant = await parseResponse(accessGrantSchema, granted);
    const listed = await app.request(
      `/api/v1/authorization/grants?organizationId=${organizationId}&scopeType=organization&scopeId=${organizationId}&targetActorId=${member}`,
      { headers: serviceHeaders(organizer) },
    );
    expect(await listed.json()).toMatchObject({
      grants: [{ id: grant.id, actorId: member, permission: "organizations.update" }],
    });

    const allowed = await app.request(
      `/api/v1/authorization/effective-access?organizationId=${organizationId}&permissions=organizations.update`,
      { headers: serviceHeaders(member) },
    );
    expect(await allowed.json()).toMatchObject({
      permissions: [{ permission: "organizations.update", allowed: true }],
    });

    const other = await app.request("/api/v1/organizations", {
      method: "POST",
      headers: serviceHeaders(otherOrganizer),
      body: JSON.stringify({ name: "Other Authorization Org", timeZone: "UTC" }),
    });
    const { organizationId: otherOrganizationId } = await parseResponse(
      createOrganizationResponseSchema,
      other,
    );
    const crossTenantDelete = await app.request(
      `/api/v1/authorization/grants/${grant.id}?organizationId=${otherOrganizationId}`,
      { method: "DELETE", headers: serviceHeaders(otherOrganizer) },
    );
    expect(crossTenantDelete.status).toBe(404);
  });

  it("authorization: changes organization roles only within the manager's authority", async () => {
    const { app, modules } = buildAppWithModules(stubFetch);
    const organizer = "actor-role-organizer";
    const staff = "actor-role-staff";
    const member = "actor-role-member";
    const outsider = "actor-role-outsider";
    const organizationId = await createOrganization(app, organizer, "Roles Org");
    // Promoting a third staff member needs more seats than the free plan (ADR-0025).
    await assignOrganizationPlanForTest(modules, {
      organizationId: asOrganizationId(organizationId),
      actorId: asActorId(organizer),
    });
    await joinOrganization(app, organizationId, organizer, staff, "staff");
    await joinOrganization(app, organizationId, organizer, member, "member");
    await createOrganization(app, outsider, "Outsider Org");
    const changeRole = (actorId: string, targetActorId: string, body: unknown) =>
      app.request(`/api/v1/organizations/${organizationId}/members/${targetActorId}/role`, {
        method: "PATCH",
        headers: serviceHeaders(actorId),
        body: JSON.stringify(body),
      });

    expect((await changeRole(staff, member, { role: "staff" })).status).toBe(403);
    expect((await changeRole(outsider, member, { role: "staff" })).status).toBe(403);
    expect((await changeRole(organizer, member, { role: "owner" })).status).toBe(400);
    expect((await changeRole(organizer, "actor-role-unknown", { role: "staff" })).status).toBe(404);
    expect((await changeRole(organizer, organizer, { role: "member" })).status).toBe(409);

    const promoted = await changeRole(organizer, member, {
      role: "staff",
      reason: "Ayuda con las inscripciones",
    });
    expect(promoted.status).toBe(200);
    expect(await parseResponse(organizationRoleAssignmentSchema, promoted)).toMatchObject({
      organizationId,
      actorId: member,
      role: "staff",
    });
    const access = await app.request(
      `/api/v1/authorization/effective-access?organizationId=${organizationId}&permissions=organizations.memberships.read`,
      { headers: serviceHeaders(member) },
    );
    expect(await access.json()).toMatchObject({
      permissions: [{ permission: "organizations.memberships.read", allowed: true }],
    });

    const delegated = await app.request("/api/v1/authorization/grants", {
      method: "PUT",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        targetActorId: staff,
        organizationId,
        permission: "authorization.roles.manage",
        effect: "allow",
        scopeType: "organization",
        scopeId: organizationId,
      }),
    });
    expect(delegated.status).toBe(200);
    expect((await changeRole(staff, organizer, { role: "member" })).status).toBe(403);
    const organizerAccess = await app.request(
      `/api/v1/authorization/effective-access?organizationId=${organizationId}&permissions=authorization.roles.manage`,
      { headers: serviceHeaders(organizer) },
    );
    expect(await organizerAccess.json()).toMatchObject({
      permissions: [{ permission: "authorization.roles.manage", allowed: true }],
    });
  });
});

describe("apps/api http competition-scoped delegation", () => {
  it("grants dispute review in one competition, lists it, revokes it and audits both", async () => {
    const { app, modules } = buildAppWithModules(stubFetch);
    const organizer = "actor-delegation-organizer";
    const staff = "actor-delegation-staff";
    const organizationId = await createOrganization(app, organizer, "Delegation Org");
    // Two active competitions need a paid plan (ADR-0025).
    await assignOrganizationPlanForTest(modules, {
      organizationId: asOrganizationId(organizationId),
      actorId: asActorId(organizer),
    });
    const competitionA = await createCompetition(app, organizer, organizationId, "Copa A");
    const competitionB = await createCompetition(app, organizer, organizationId, "Copa B");
    // Competition staff of both, without results.approve until an organizer delegates it.
    await joinCompetition(app, organizationId, competitionA, organizer, staff, "staff");
    await joinCompetition(app, organizationId, competitionB, organizer, staff, "staff");
    // The queue answers 404 to an actor without the capability anywhere in the competition.
    const reviewDisputes = async (competitionId: string) =>
      (
        await app.request(
          `/api/v1/organizations/${organizationId}/competitions/${competitionId}/disputes`,
          { headers: serviceHeaders(staff) },
        )
      ).status;
    const staffGrants = async () =>
      parseResponse(
        listAccessGrantsResponseSchema,
        await app.request(`/api/v1/organizations/${organizationId}/members/${staff}/grants`, {
          headers: serviceHeaders(organizer),
        }),
      );

    expect(await reviewDisputes(competitionA)).toBe(404);

    const granted = await app.request("/api/v1/authorization/grants", {
      method: "PUT",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        targetActorId: staff,
        organizationId,
        competitionId: competitionA,
        permission: "encounters.results.approve",
        effect: "allow",
        scopeType: "competition",
        scopeId: competitionA,
      }),
    });
    expect(granted.status).toBe(200);
    const grant = await parseResponse(accessGrantSchema, granted);

    expect(await reviewDisputes(competitionA)).toBe(200);
    expect(await reviewDisputes(competitionB)).toBe(404);
    expect((await staffGrants()).grants).toMatchObject([
      {
        id: grant.id,
        permission: "encounters.results.approve",
        scopeType: "competition",
        scopeId: competitionA,
      },
    ]);

    const revoked = await app.request(
      `/api/v1/authorization/grants/${grant.id}?organizationId=${organizationId}&competitionId=${competitionA}`,
      { method: "DELETE", headers: serviceHeaders(organizer) },
    );
    expect(revoked.status).toBe(204);
    expect(await reviewDisputes(competitionA)).toBe(404);
    expect((await staffGrants()).grants).toEqual([]);

    const audit = await parseResponse(
      listOrganizationAuditResponseSchema,
      await app.request(`/api/v1/organizations/${organizationId}/audit`, {
        headers: serviceHeaders(organizer),
      }),
    );
    // Both entries can share a timestamp, so their order is not asserted.
    expect(
      audit.entries
        .filter((entry) => entry.action.startsWith("authorization.grant."))
        .map((entry) => [entry.action, entry.actorId, entry.competitionId])
        .sort(([left], [right]) => String(left).localeCompare(String(right))),
    ).toEqual([
      ["authorization.grant.created", organizer, competitionA],
      ["authorization.grant.deleted", organizer, competitionA],
    ]);
  });

  it("refuses grant reads and changes from a captain", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-delegation-organizer-2";
    const captain = "actor-delegation-captain";
    const organizationId = await createOrganization(app, organizer, "Captain Org");
    const competitionId = await createCompetition(app, organizer, organizationId, "Copa C");
    await joinCompetition(app, organizationId, competitionId, organizer, captain, "captain");
    const grantBody = (actorId: string) =>
      JSON.stringify({
        targetActorId: actorId,
        organizationId,
        competitionId,
        permission: "encounters.results.approve",
        effect: "allow",
        scopeType: "competition",
        scopeId: competitionId,
      });
    const existing = await parseResponse(
      accessGrantSchema,
      await app.request("/api/v1/authorization/grants", {
        method: "PUT",
        headers: serviceHeaders(organizer),
        body: grantBody(captain),
      }),
    );

    const put = await app.request("/api/v1/authorization/grants", {
      method: "PUT",
      headers: serviceHeaders(captain),
      body: grantBody(organizer),
    });
    const remove = await app.request(
      `/api/v1/authorization/grants/${existing.id}?organizationId=${organizationId}&competitionId=${competitionId}`,
      { method: "DELETE", headers: serviceHeaders(captain) },
    );
    const list = await app.request(
      `/api/v1/organizations/${organizationId}/members/${captain}/grants`,
      { headers: serviceHeaders(captain) },
    );

    expect([put.status, remove.status, list.status]).toEqual([403, 403, 403]);
    expect(
      (
        await app.request(`/api/v1/organizations/${organizationId}/members/${captain}/grants`, {
          headers: serviceHeaders(organizer),
        })
      ).status,
    ).toBe(200);
  });

  it("refuses the deny that would remove the last organizer's administration", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-delegation-sole-organizer";
    const organizationId = await createOrganization(app, organizer, "Sole Organizer Org");

    const denied = await app.request("/api/v1/authorization/grants", {
      method: "PUT",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        targetActorId: organizer,
        organizationId,
        permission: "authorization.grants.manage",
        effect: "deny",
        scopeType: "organization",
        scopeId: organizationId,
      }),
    });

    expect(denied.status).toBe(409);
    expect(await denied.json()).toMatchObject({ code: "authorization.last_organizer" });

    // With a second organizer denied grant management, the first may not step down.
    const second = "actor-delegation-second-organizer";
    await joinOrganization(app, organizationId, organizer, second, "staff");
    const promoted = await app.request(
      `/api/v1/organizations/${organizationId}/members/${second}/role`,
      {
        method: "PATCH",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ role: "organizer" }),
      },
    );
    expect(promoted.status).toBe(200);
    const denySecond = await app.request("/api/v1/authorization/grants", {
      method: "PUT",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        targetActorId: second,
        organizationId,
        permission: "authorization.grants.manage",
        effect: "deny",
        scopeType: "organization",
        scopeId: organizationId,
      }),
    });
    expect(denySecond.status).toBe(200);
    const stepDown = await app.request(
      `/api/v1/organizations/${organizationId}/members/${organizer}/role`,
      {
        method: "PATCH",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ role: "member" }),
      },
    );
    expect(stepDown.status).toBe(409);
    expect(await stepDown.json()).toMatchObject({ code: "authorization.last_organizer" });
  });
});

describe("apps/api http staff seats", () => {
  it("counts competition-only staff once on the free plan and refuses a third person", async () => {
    const { app, modules } = buildAppWithModules(stubFetch);
    const organizer = "actor-seats-organizer";
    const referee = "actor-seats-referee";
    const player = "actor-seats-player";
    const newcomer = "actor-seats-newcomer";
    const organizationId = await createOrganization(app, organizer, "Seats Org");
    const assignPlan = (planKey: "league" | "free") =>
      assignOrganizationPlanForTest(modules, {
        organizationId: asOrganizationId(organizationId),
        actorId: asActorId(organizer),
        planKey,
      });
    // A downgraded organization keeps both competitions and the free plan's two seats.
    await assignPlan("league");
    const competitionA = await createCompetition(app, organizer, organizationId, "Copa A");
    const competitionB = await createCompetition(app, organizer, organizationId, "Copa B");
    const competitionC = await createCompetition(app, organizer, organizationId, "Copa C");
    await assignPlan("free");
    const invite = (path: string, role: string) =>
      app.request(`/api/v1/organizations/${organizationId}${path}/invitations`, {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ role }),
      });
    const pendingStaffInvite = await parseResponse(
      createInvitationResponseSchema,
      await invite(`/competitions/${competitionB}`, "staff"),
    );
    await joinCompetition(app, organizationId, competitionA, organizer, referee, "staff");
    await joinCompetition(app, organizationId, competitionB, organizer, referee, "player");
    await joinCompetition(app, organizationId, competitionB, organizer, player, "player");
    const changeCompetitionRole = (actorId: string) =>
      app.request(
        `/api/v1/organizations/${organizationId}/competitions/${competitionB}/members/${actorId}/role`,
        {
          method: "PATCH",
          headers: serviceHeaders(organizer),
          body: JSON.stringify({ role: "staff" }),
        },
      );
    const staffMembers = async () => {
      const plan = await app.request(`/api/v1/organizations/${organizationId}/billing/plan`, {
        headers: serviceHeaders(organizer),
      });
      return ((await plan.json()) as { usage: { staffMembers: number } }).usage.staffMembers;
    };

    expect(await staffMembers()).toBe(2);
    expect((await invite("", "staff")).status).toBe(402);
    // A competition staff link names no one; a seat holder may still use it on a full plan.
    const linkC = await invite(`/competitions/${competitionC}`, "staff");
    expect(linkC.status).toBe(201);
    const refereeInC = await app.request("/api/v1/competitions/invitations/accept", {
      method: "POST",
      headers: serviceHeaders(referee),
      body: JSON.stringify({
        token: (await parseResponse(createInvitationResponseSchema, linkC)).token,
      }),
    });
    expect(refereeInC.status).toBe(200);
    const accepted = await app.request("/api/v1/competitions/invitations/accept", {
      method: "POST",
      headers: serviceHeaders(newcomer),
      body: JSON.stringify({ token: pendingStaffInvite.token }),
    });
    expect(accepted.status).toBe(402);
    expect(await accepted.json()).toMatchObject({ code: "organizations.staff_limit_reached" });
    expect((await changeCompetitionRole(player)).status).toBe(402);
    expect((await changeCompetitionRole(referee)).status).toBe(200);
    expect(await staffMembers()).toBe(2);
  });
});

describe("apps/api http staff seats after an earlier redemption", () => {
  it("checks the seat when an already redeemed competition staff link joins the competition", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-late-seat-organizer";
    const referee = "actor-late-seat-referee";
    const latecomer = "actor-late-seat-latecomer";
    const organizationId = await createOrganization(app, organizer, "Late Seat Org");
    const competitionId = await createCompetition(app, organizer, organizationId, "Copa L");
    const link = await parseResponse(
      createInvitationResponseSchema,
      await app.request(
        `/api/v1/organizations/${organizationId}/competitions/${competitionId}/invitations`,
        {
          method: "POST",
          headers: serviceHeaders(organizer),
          body: JSON.stringify({ role: "staff" }),
        },
      ),
    );
    // Redeemed through the organization endpoint: a membership, but no competition seat yet.
    const redeemed = await app.request("/api/v1/organizations/invitations/accept", {
      method: "POST",
      headers: serviceHeaders(latecomer),
      body: JSON.stringify({ token: link.token }),
    });
    expect(redeemed.status).toBe(200);
    await joinCompetition(app, organizationId, competitionId, organizer, referee, "staff");

    const joined = await app.request("/api/v1/competitions/invitations/accept", {
      method: "POST",
      headers: serviceHeaders(latecomer),
      body: JSON.stringify({ token: link.token }),
    });

    expect(joined.status).toBe(402);
    expect(await joined.json()).toMatchObject({ code: "organizations.staff_limit_reached" });
    const plan = await app.request(`/api/v1/organizations/${organizationId}/billing/plan`, {
      headers: serviceHeaders(organizer),
    });
    expect(await plan.json()).toMatchObject({ usage: { staffMembers: 2 } });
  });

  it("checks the seat when onboarding completes with an already redeemed staff link", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-onboarding-seat-organizer";
    const referee = "actor-onboarding-seat-referee";
    const latecomer = "actor-onboarding-seat-latecomer";
    const organizationId = await createOrganization(app, organizer, "Onboarding Seat Org");
    const competitionId = await createCompetition(app, organizer, organizationId, "Copa O");
    const link = await staffLink(app, organizationId, competitionId, organizer);
    const redeemed = await app.request("/api/v1/organizations/invitations/accept", {
      method: "POST",
      headers: serviceHeaders(latecomer),
      body: JSON.stringify({ token: link }),
    });
    expect(redeemed.status).toBe(200);
    await joinCompetition(app, organizationId, competitionId, organizer, referee, "staff");

    const completed = await app.request("/api/v1/identity/onboarding/invitation", {
      method: "POST",
      headers: serviceHeaders(latecomer),
      body: JSON.stringify({ token: link }),
    });

    expect(completed.status).toBe(402);
    expect(await completed.json()).toMatchObject({ code: "organizations.staff_limit_reached" });
  });

  it("returns the membership when a staff link is retried after its holder left staff", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-retry-seat-organizer";
    const referee = "actor-retry-seat-referee";
    const other = "actor-retry-seat-other";
    const organizationId = await createOrganization(app, organizer, "Retry Seat Org");
    const competitionId = await createCompetition(app, organizer, organizationId, "Copa R");
    const link = await staffLink(app, organizationId, competitionId, organizer);
    const accept = () =>
      app.request("/api/v1/competitions/invitations/accept", {
        method: "POST",
        headers: serviceHeaders(referee),
        body: JSON.stringify({ token: link }),
      });
    expect((await accept()).status).toBe(200);
    const demoted = await app.request(
      `/api/v1/organizations/${organizationId}/competitions/${competitionId}/members/${referee}/role`,
      {
        method: "PATCH",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ role: "player" }),
      },
    );
    expect(demoted.status).toBe(200);
    await joinCompetition(app, organizationId, competitionId, organizer, other, "staff");

    const retried = await accept();

    expect(retried.status).toBe(200);
    const plan = await app.request(`/api/v1/organizations/${organizationId}/billing/plan`, {
      headers: serviceHeaders(organizer),
    });
    expect(await plan.json()).toMatchObject({ usage: { staffMembers: 2 } });
  });

  it("POST /authorization/effective-access/batch resolves distinct scopes in order and validates bounds", async () => {
    const { app, modules } = buildAppWithModules(stubFetch);
    const organizer = "actor-batch-organizer";
    const staff = "actor-batch-staff";
    const organizationId = await createOrganization(app, organizer, "Batch Org");
    await assignOrganizationPlanForTest(modules, {
      organizationId: asOrganizationId(organizationId),
      actorId: asActorId(organizer),
    });
    const competitionA = await createCompetition(app, organizer, organizationId, "Copa Batch A");
    const competitionB = await createCompetition(app, organizer, organizationId, "Copa Batch B");
    await joinCompetition(app, organizationId, competitionA, organizer, staff, "staff");
    await joinCompetition(app, organizationId, competitionB, organizer, staff, "staff");
    const granted = await app.request("/api/v1/authorization/grants", {
      method: "PUT",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        targetActorId: staff,
        organizationId,
        competitionId: competitionA,
        permission: "encounters.results.approve",
        effect: "allow",
        scopeType: "competition",
        scopeId: competitionA,
      }),
    });
    expect(granted.status).toBe(200);

    const batch = await app.request("/api/v1/authorization/effective-access/batch", {
      method: "POST",
      headers: serviceHeaders(staff),
      body: JSON.stringify({
        requests: [
          {
            scope: { organizationId, competitionId: competitionA },
            permissions: ["encounters.results.approve"],
          },
          {
            scope: { organizationId, competitionId: competitionB },
            permissions: ["encounters.results.approve"],
          },
          {
            scope: { organizationId },
            permissions: ["organizations.update"],
          },
        ],
      }),
    });
    expect(batch.status).toBe(200);
    const body = await parseResponse(effectiveAccessBatchResponseSchema, batch);
    expect(body.results).toHaveLength(3);
    expect(body.results[0]?.permissions).toEqual([
      expect.objectContaining({ permission: "encounters.results.approve", allowed: true }),
    ]);
    expect(body.results[1]?.permissions).toEqual([
      expect.objectContaining({ permission: "encounters.results.approve", allowed: false }),
    ]);
    expect(body.results[2]?.permissions).toEqual([
      expect.objectContaining({ permission: "organizations.update", allowed: false }),
    ]);

    const empty = await app.request("/api/v1/authorization/effective-access/batch", {
      method: "POST",
      headers: serviceHeaders(staff),
      body: JSON.stringify({ requests: [] }),
    });
    expect(empty.status).toBe(400);

    const tooMany = await app.request("/api/v1/authorization/effective-access/batch", {
      method: "POST",
      headers: serviceHeaders(staff),
      body: JSON.stringify({
        requests: Array.from({ length: 26 }, () => ({
          scope: { organizationId },
          permissions: ["organizations.update"],
        })),
      }),
    });
    expect(tooMany.status).toBe(400);
  });
});

async function staffLink(
  app: ReturnType<typeof buildApp>,
  organizationId: string,
  competitionId: string,
  organizer: string,
): Promise<string> {
  const created = await app.request(
    `/api/v1/organizations/${organizationId}/competitions/${competitionId}/invitations`,
    { method: "POST", headers: serviceHeaders(organizer), body: JSON.stringify({ role: "staff" }) },
  );
  return (await parseResponse(createInvitationResponseSchema, created)).token;
}

async function createCompetition(
  app: ReturnType<typeof buildApp>,
  actorId: string,
  organizationId: string,
  name: string,
): Promise<string> {
  const created = await app.request(`/api/v1/organizations/${organizationId}/competitions`, {
    method: "POST",
    headers: serviceHeaders(actorId),
    body: JSON.stringify({ ...onboardingCompetition, name }),
  });
  return (await parseResponse(competitionDraftSchema, created)).competition.id;
}

async function joinCompetition(
  app: ReturnType<typeof buildApp>,
  organizationId: string,
  competitionId: string,
  organizer: string,
  actorId: string,
  role: "staff" | "captain" | "player",
): Promise<void> {
  const invitation = await app.request(
    `/api/v1/organizations/${organizationId}/competitions/${competitionId}/invitations`,
    { method: "POST", headers: serviceHeaders(organizer), body: JSON.stringify({ role }) },
  );
  const { token } = await parseResponse(createInvitationResponseSchema, invitation);
  const accepted = await app.request("/api/v1/competitions/invitations/accept", {
    method: "POST",
    headers: serviceHeaders(actorId),
    body: JSON.stringify({ token }),
  });
  expect(accepted.ok).toBe(true);
}

async function createOrganization(
  app: ReturnType<typeof buildApp>,
  actorId: string,
  name: string,
): Promise<string> {
  const created = await app.request("/api/v1/organizations", {
    method: "POST",
    headers: serviceHeaders(actorId),
    body: JSON.stringify({ name, timeZone: "UTC" }),
  });
  return (await parseResponse(createOrganizationResponseSchema, created)).organizationId;
}

async function joinOrganization(
  app: ReturnType<typeof buildApp>,
  organizationId: string,
  organizer: string,
  actorId: string,
  role: "staff" | "member",
): Promise<void> {
  const invitation = await app.request(`/api/v1/organizations/${organizationId}/invitations`, {
    method: "POST",
    headers: serviceHeaders(organizer),
    body: JSON.stringify({ role }),
  });
  const { token } = await parseResponse(createInvitationResponseSchema, invitation);
  const accepted = await app.request("/api/v1/organizations/invitations/accept", {
    method: "POST",
    headers: serviceHeaders(actorId),
    body: JSON.stringify({ token }),
  });
  expect(accepted.ok).toBe(true);
}
