import { createOrganizationCompetitionFixture } from "@/http/organization-competition.fixture.ts";
import { describe, expect, it, vi } from "vite-plus/test";
import {
  createRosterInvitationResponseSchema,
  entryInvitationLinkResponseSchema,
  listCompetitionParticipantsResponseSchema,
  listActivitiesResponseSchema,
  publicEntryInvitationLinkSchema,
  searchEntryInviteesResponseSchema,
  sentEntryInvitationSchema,
} from "@futrob/api-contracts";
import {
  buildApp,
  INTERNAL_JOB_SECRET,
  onboardingCompetition,
  serviceHeaders,
  stubFetch,
} from "@/http/http-app.harness.ts";
import { parseResponse } from "@/http/parse-response.ts";

type App = ReturnType<typeof buildApp>;

async function competition(app: App, organizer: string, teams = { min: 2, max: 8 }) {
  const created = await createOrganizationCompetitionFixture(app, {
    method: "POST",
    headers: serviceHeaders(organizer),
    body: JSON.stringify({
      name: `Org ${organizer}`,
      competition: { ...onboardingCompetition, name: "Liga Interclubes", teams },
      gameAccount: null,
    }),
  });
  const body = created;
  const organizationId = body.organizationId;
  const competitionId = body.competition.competition.id;
  return {
    organizationId,
    competitionId,
    base: `/v1/organizations/${organizationId}/competitions/${competitionId}/entry-invitations`,
  };
}

async function player(app: App, actorId: string, gamertag: string) {
  const response = await app.request("/v1/players/me/game-accounts", {
    method: "POST",
    headers: serviceHeaders(actorId),
    body: JSON.stringify({ identifier: gamertag, platform: "playstation", gameEdition: "FC 26" }),
  });
  expect(response.status).toBe(201);
}

function post(app: App, path: string, actorId: string, body?: unknown) {
  return app.request(path, {
    method: "POST",
    headers: serviceHeaders(actorId),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("apps/api http entry invitations", () => {
  it("invites a player who accepts, names the team and becomes its approved captain", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-entry-organizer";
    const condor = "actor-entry-condor";
    const { organizationId, competitionId, base } = await competition(app, organizer);
    await player(app, condor, "Condor10");
    await player(app, "actor-entry-ricardo", "ricardo_9");

    const search = await app.request(`${base}/candidates?q=con`, {
      headers: serviceHeaders(organizer),
    });
    expect(await search.json()).toMatchObject({
      players: [
        {
          actorId: condor,
          gamertag: "Condor10",
          club: null,
          inCompetition: false,
          invitationPending: false,
        },
      ],
    });
    const tooShort = await app.request(`${base}/candidates?q=co`, {
      headers: serviceHeaders(organizer),
    });
    expect(tooShort.status).toBe(400);

    const sent = await post(app, base, organizer, {
      inviteeActorId: condor,
      inviteeLabel: "Condor10",
      message: "¡Hola! Nos gustaría contar con ustedes.",
    });
    expect(sent.status).toBe(201);
    const invitation = await parseResponse(sentEntryInvitationSchema, sent);

    const pendingFeed = await app.request(
      "/v1/players/me/activities?status=open&requiresAction=true",
      { headers: serviceHeaders(condor) },
    );
    expect(await parseResponse(listActivitiesResponseSchema, pendingFeed)).toMatchObject({
      activities: [
        {
          kind: "entry_invitation",
          resourceType: "entry_invitation",
          resourceId: invitation.id,
          subject: { competitionName: "Liga Interclubes" },
        },
      ],
    });
    const inbox = await app.request("/v1/players/me/entry-invitations", {
      headers: serviceHeaders(condor),
    });
    expect(await inbox.json()).toMatchObject({
      invitations: [
        {
          id: invitation.id,
          status: "pending",
          message: "¡Hola! Nos gustaría contar con ustedes.",
          competition: { id: competitionId, name: "Liga Interclubes" },
        },
      ],
    });

    const strangerPreview = await app.request(`/v1/entry-invitations/${invitation.id}`, {
      headers: serviceHeaders("actor-entry-ricardo"),
    });
    expect(strangerPreview.status).toBe(403);

    const acceptPath = `/v1/entry-invitations/${invitation.id}/accept`;
    const acceptBody = { teamName: "Cóndor FC", creationKey: "entry-accept-0001" };
    const accepted = await post(app, acceptPath, condor, acceptBody);
    expect(accepted.status).toBe(201);
    expect(await accepted.json()).toMatchObject({
      organizationId,
      competitionId,
      application: { status: "approved", teamName: "Cóndor FC" },
    });
    const retried = await post(app, acceptPath, condor, acceptBody);
    expect(retried.status).toBe(201);

    const participants = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionId}/participants`,
      { headers: serviceHeaders(organizer) },
    );
    expect(await participants.json()).toMatchObject({
      participants: [{ status: "approved" }],
    });
    const mine = await app.request("/v1/competitions/mine", {
      headers: serviceHeaders(condor),
    });
    expect(await mine.json()).toMatchObject({
      competitions: [{ competition: { id: competitionId }, role: "captain" }],
    });
    const closedFeed = await app.request(
      "/v1/players/me/activities?status=open&requiresAction=true",
      { headers: serviceHeaders(condor) },
    );
    expect(await closedFeed.json()).toMatchObject({ activities: [] });

    const sentList = await app.request(base, { headers: serviceHeaders(organizer) });
    expect(await sentList.json()).toMatchObject({
      invitations: [{ id: invitation.id, status: "accepted", inviteeLabel: "Condor10" }],
    });
    const searchAfter = await app.request(`${base}/candidates?q=condor`, {
      headers: serviceHeaders(organizer),
    });
    expect(await searchAfter.json()).toMatchObject({ players: [{ inCompetition: true }] });
  });

  it("frees the players of a team the organizer removes to join another team", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-entry-organizer-removal";
    const captain = "actor-entry-removed-captain";
    const { organizationId, competitionId, base } = await competition(app, organizer);
    await player(app, captain, "RemovedCaptain");
    const enter = async (teamName: string, creationKey: string) => {
      const sent = await parseResponse(
        sentEntryInvitationSchema,
        await post(app, base, organizer, { inviteeActorId: captain, inviteeLabel: "captain" }),
      );
      return post(app, `/v1/entry-invitations/${sent.id}/accept`, captain, {
        teamName,
        creationKey,
      });
    };
    expect((await enter("Primero", "entry-removal-0001")).status).toBe(201);
    const participantsPath = `/v1/organizations/${organizationId}/competitions/${competitionId}/participants`;
    const { participants } = await parseResponse(
      listCompetitionParticipantsResponseSchema,
      await app.request(participantsPath, { headers: serviceHeaders(organizer) }),
    );
    const entryPath = `${participantsPath}/${participants[0]?.id}`;

    const denied = await app.request(entryPath, {
      method: "DELETE",
      headers: serviceHeaders(captain),
    });
    expect(denied.status).toBe(403);
    const removed = await app.request(entryPath, {
      method: "DELETE",
      headers: serviceHeaders(organizer),
    });
    expect(removed.status).toBe(204);

    const again = await enter("Segundo", "entry-removal-0002");
    expect(again.status).toBe(201);
    expect(await again.json()).toMatchObject({ application: { teamName: "Segundo" } });
  });

  it("starts a removed team over: old invitations stop working and its roster is open", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-entry-organizer-restart";
    const captain = "actor-entry-restart-captain";
    const member = "actor-entry-restart-member";
    const { organizationId, competitionId, base } = await competition(app, organizer);
    await player(app, captain, "RestartCaptain");
    await player(app, member, "RestartMember");
    const invitation = await parseResponse(
      sentEntryInvitationSchema,
      await post(app, base, organizer, { inviteeActorId: captain, inviteeLabel: "captain" }),
    );
    const acceptPath = `/v1/entry-invitations/${invitation.id}/accept`;
    const accepted = await post(app, acceptPath, captain, {
      teamName: "Vuelve",
      creationKey: "entry-restart-0001",
    });
    expect(accepted.status).toBe(201);
    const competitionPath = `/v1/organizations/${organizationId}/competitions/${competitionId}`;
    const { participants } = await parseResponse(
      listCompetitionParticipantsResponseSchema,
      await app.request(`${competitionPath}/participants`, { headers: serviceHeaders(organizer) }),
    );
    const teamId = participants[0]?.teamId ?? "";
    const teamPath = `${competitionPath}/teams/${teamId}`;
    const joinLink = async () =>
      (
        await parseResponse(
          createRosterInvitationResponseSchema,
          await post(app, `${teamPath}/roster-invitations`, organizer, { role: "player" }),
        )
      ).token;
    const join = (token: string) => post(app, "/v1/roster-invitations/accept", member, { token });
    const oldToken = await joinLink();
    expect((await join(oldToken)).status).toBe(201);
    expect((await post(app, `${teamPath}/roster/close`, organizer)).status).toBe(200);

    const removed = await app.request(`${competitionPath}/participants/${participants[0]?.id}`, {
      method: "DELETE",
      headers: serviceHeaders(organizer),
    });
    expect(removed.status).toBe(204);
    const returning = await post(app, acceptPath, captain, {
      teamName: "Vuelve",
      creationKey: "entry-restart-0001",
    });
    expect(returning.status).toBe(409);
    expect(await returning.json()).toMatchObject({
      code: "competitions.entry_invitation_already_decided",
    });

    const readded = await post(app, `${competitionPath}/participants`, organizer, {
      kind: "existing-team",
      teamId,
    });
    expect(readded.status).toBe(201);
    expect(await (await join(oldToken)).json()).toMatchObject({
      code: "teams.roster_invitation_revoked",
    });
    expect((await join(await joinLink())).status).toBe(201);
  });

  it("lets the invited player decline and the organizer revoke", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-entry-organizer-2";
    const { base } = await competition(app, organizer);
    await player(app, "actor-entry-decliner", "decliner");
    await player(app, "actor-entry-revoked", "revoked");

    const declined = await parseResponse(
      sentEntryInvitationSchema,
      await post(app, base, organizer, {
        inviteeActorId: "actor-entry-decliner",
        inviteeLabel: "decliner",
      }),
    );
    const decline = await post(
      app,
      `/v1/entry-invitations/${declined.id}/decline`,
      "actor-entry-decliner",
    );
    expect(decline.status).toBe(204);
    const acceptDeclined = await post(
      app,
      `/v1/entry-invitations/${declined.id}/accept`,
      "actor-entry-decliner",
      { teamName: "Tarde", creationKey: "entry-declined-0001" },
    );
    expect(acceptDeclined.status).toBe(409);
    expect(await acceptDeclined.json()).toMatchObject({
      code: "competitions.entry_invitation_already_decided",
    });

    const revoked = await parseResponse(
      sentEntryInvitationSchema,
      await post(app, base, organizer, {
        inviteeActorId: "actor-entry-revoked",
        inviteeLabel: "r",
      }),
    );
    const revoke = await app.request(`${base}/${revoked.id}`, {
      method: "DELETE",
      headers: serviceHeaders(organizer),
    });
    expect(revoke.status).toBe(204);
    const preview = await app.request(`/v1/entry-invitations/${revoked.id}`, {
      headers: serviceHeaders("actor-entry-revoked"),
    });
    expect(preview.status).toBe(400);
    expect(await preview.json()).toMatchObject({ code: "competitions.entry_invitation_revoked" });
  });

  it("replaces an expired invitation and closes its activity", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-01T12:00:00.000Z") });
    try {
      const app = buildApp(stubFetch);
      const organizer = "actor-entry-organizer-expiry";
      const invitee = "actor-entry-expiry";
      const { organizationId, base } = await competition(app, organizer);
      await player(app, invitee, "expiry");
      const invite = async () =>
        parseResponse(
          sentEntryInvitationSchema,
          await post(app, base, organizer, { inviteeActorId: invitee, inviteeLabel: "expiry" }),
        );
      const first = await invite();
      vi.setSystemTime(new Date("2026-11-15T12:00:00.000Z"));
      const second = await invite();

      const feed = await parseResponse(
        listActivitiesResponseSchema,
        await app.request(`/v1/organizations/${organizationId}/activities`, {
          headers: serviceHeaders(organizer),
        }),
      );
      const statuses = new Map(feed.activities.map((item) => [item.resourceId, item.status]));
      expect(statuses.get(first.id)).toBe("closed");
      expect(statuses.get(second.id)).toBe("open");
    } finally {
      vi.useRealTimers();
    }
  });

  it("marks each candidate as entered, invited or free in one search", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-entry-organizer-states";
    const { base } = await competition(app, organizer);
    const otherOrganizer = "actor-entry-organizer-elsewhere";
    const other = await competition(app, otherOrganizer);
    const invite = async (state: string, path = base, inviter = organizer) =>
      parseResponse(
        sentEntryInvitationSchema,
        await post(app, path, inviter, {
          inviteeActorId: `actor-${state}`,
          inviteeLabel: state,
        }),
      );
    for (const state of ["declined", "elsewhere", "entered", "free", "pending", "revoked"]) {
      await player(app, `actor-${state}`, `cand_${state}`);
    }

    const entered = await invite("entered");
    const accepted = await post(
      app,
      `/v1/entry-invitations/${entered.id}/accept`,
      "actor-entered",
      { teamName: "Cóndor FC", creationKey: "entry-states-0001" },
    );
    expect(accepted.status).toBe(201);
    const declined = await invite("declined");
    await post(app, `/v1/entry-invitations/${declined.id}/decline`, "actor-declined");
    const revoked = await invite("revoked");
    await app.request(`${base}/${revoked.id}`, {
      method: "DELETE",
      headers: serviceHeaders(organizer),
    });
    await invite("pending");
    await invite("elsewhere", other.base, otherOrganizer);

    const search = await app.request(`${base}/candidates?q=cand`, {
      headers: serviceHeaders(organizer),
    });
    const { players } = await parseResponse(searchEntryInviteesResponseSchema, search);
    expect(
      players.map(({ gamertag, inCompetition, invitationPending }) => [
        gamertag,
        inCompetition,
        invitationPending,
      ]),
    ).toEqual([
      ["cand_declined", false, false],
      ["cand_elsewhere", false, false],
      ["cand_entered", true, false],
      ["cand_free", false, false],
      ["cand_pending", false, true],
      ["cand_revoked", false, false],
    ]);
    const nobody = await app.request(`${base}/candidates?q=nobody`, {
      headers: serviceHeaders(organizer),
    });
    expect(await nobody.json()).toEqual({ players: [] });
  });

  it("rejects inviting someone without a player profile", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-entry-organizer-3";
    const { base } = await competition(app, organizer);

    const response = await post(app, base, organizer, {
      inviteeActorId: "actor-entry-ghost",
      inviteeLabel: "ghost",
    });

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: "competitions.entry_invitee_not_found" });
  });

  it("shares one link that admits teams until the competition is full or it is regenerated", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-entry-organizer-4";
    const { base } = await competition(app, organizer, { min: 2, max: 2 });

    const link = await parseResponse(
      entryInvitationLinkResponseSchema,
      await post(app, `${base}/link`, organizer),
    );
    const again = await parseResponse(
      entryInvitationLinkResponseSchema,
      await post(app, `${base}/link`, organizer),
    );
    expect(again.link.code).toBe(link.link.code);
    expect(link.link.code).toMatch(/^[A-Za-z0-9_-]{12}$/);

    const linkPath = `/v1/entry-invitations/links/${link.link.code}`;
    const preview = await app.request(linkPath, { headers: serviceHeaders("actor-link-a") });
    expect(await preview.json()).toMatchObject({
      invitation: { channel: "link", status: "pending" },
      competition: { name: "Liga Interclubes", organizationName: `Org ${organizer}` },
      existing: null,
    });

    for (const [actor, team] of [
      ["actor-link-a", "Alfa"],
      ["actor-link-b", "Beta"],
    ] as const) {
      const joined = await post(app, `${linkPath}/accept`, actor, {
        teamName: team,
        creationKey: `link-accept-${team}`,
      });
      expect(joined.status).toBe(201);
    }
    const full = await post(app, `${linkPath}/accept`, "actor-link-c", {
      teamName: "Gamma",
      creationKey: "link-accept-Gamma",
    });
    expect(full.status).toBe(409);
    expect(await full.json()).toMatchObject({ code: "competitions.capacity_reached" });

    const regenerated = await parseResponse(
      entryInvitationLinkResponseSchema,
      await post(app, `${base}/link/regenerate`, organizer),
    );
    expect(regenerated.link.code).not.toBe(link.link.code);
    const oldLink = await app.request(linkPath, { headers: serviceHeaders("actor-link-c") });
    expect(oldLink.status).toBe(400);
    expect(await oldLink.json()).toMatchObject({ code: "competitions.entry_invitation_revoked" });
  });

  it("shows a link to a signed-out visitor until it is regenerated or the competition starts", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-entry-organizer-6";
    const { organizationId, competitionId, base } = await competition(app, organizer, {
      min: 2,
      max: 2,
    });
    const link = await parseResponse(
      entryInvitationLinkResponseSchema,
      await post(app, `${base}/link`, organizer),
    );
    const visit = (code: string) =>
      app.request(`/v1/internal/entry-invitations/links/${code}/public`, {
        headers: { Authorization: `Bearer ${INTERNAL_JOB_SECRET}` },
      });

    expect(
      await parseResponse(publicEntryInvitationLinkSchema, await visit(link.link.code)),
    ).toEqual({
      state: "open",
      competition: {
        name: "Liga Interclubes",
        organizationName: `Org ${organizer}`,
        platform: onboardingCompetition.platform,
        gameEdition: onboardingCompetition.gameEdition,
      },
    });
    expect(
      await parseResponse(publicEntryInvitationLinkSchema, await visit("unknown-code")),
    ).toEqual({ state: "unavailable", reason: "invalid" });
    const anonymous = await app.request(
      `/v1/internal/entry-invitations/links/${link.link.code}/public`,
    );
    expect(anonymous.status).toBe(401);

    for (const [actor, team] of [
      ["actor-public-a", "Alfa"],
      ["actor-public-b", "Beta"],
    ] as const) {
      const joined = await post(
        app,
        `/v1/entry-invitations/links/${link.link.code}/accept`,
        actor,
        {
          teamName: team,
          creationKey: `public-accept-${team}`,
        },
      );
      expect(joined.status).toBe(201);
    }
    const published = await post(
      app,
      `/v1/organizations/${organizationId}/competitions/${competitionId}/publish`,
      organizer,
    );
    expect(published.status).toBe(200);
    expect(
      await parseResponse(publicEntryInvitationLinkSchema, await visit(link.link.code)),
    ).toEqual({ state: "unavailable", reason: "closed" });
  });

  it("reports a regenerated link as invalid to a signed-out visitor", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-entry-organizer-7";
    const { base } = await competition(app, organizer);
    const link = await parseResponse(
      entryInvitationLinkResponseSchema,
      await post(app, `${base}/link`, organizer),
    );
    await post(app, `${base}/link/regenerate`, organizer);

    const visit = await app.request(
      `/v1/internal/entry-invitations/links/${link.link.code}/public`,
      { headers: { Authorization: `Bearer ${INTERNAL_JOB_SECRET}` } },
    );

    expect(await parseResponse(publicEntryInvitationLinkSchema, visit)).toEqual({
      state: "unavailable",
      reason: "invalid",
    });
  });

  it("offers every EA club the player declared as a name for the team", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-entry-organizer-8";
    const captain = "actor-entry-two-clubs";
    const { base } = await competition(app, organizer);
    await app.request("/v1/identity/onboarding/player", {
      method: "POST",
      headers: serviceHeaders(captain),
      body: JSON.stringify({ gameAccount: null }),
    });
    for (const [externalClubId, name] of [
      ["10754", "Fera Enjaulada"],
      ["20001", "Cóndor FC"],
    ] as const) {
      const declared = await post(app, "/v1/players/me/external-club", captain, {
        providerKey: "ea-clubs",
        externalClubId,
        platform: "common-gen5",
        gameEdition: "fc26",
        name,
        imageUrl: null,
      });
      expect(declared.status).toBeLessThan(300);
    }
    const link = await parseResponse(
      entryInvitationLinkResponseSchema,
      await post(app, `${base}/link`, organizer),
    );

    const preview = await app.request(`/v1/entry-invitations/links/${link.link.code}`, {
      headers: serviceHeaders(captain),
    });

    expect(await preview.json()).toMatchObject({
      suggestedTeamNames: expect.arrayContaining(["Fera Enjaulada", "Cóndor FC"]),
    });
  });

  it("keeps invitations to the competition's operators", async () => {
    const app = buildApp(stubFetch);
    const { base } = await competition(app, "actor-entry-organizer-5");

    const link = await post(app, `${base}/link`, "actor-entry-outsider");
    const search = await app.request(`${base}/candidates?q=abc`, {
      headers: serviceHeaders("actor-entry-outsider"),
    });

    expect(link.status).toBe(403);
    expect(search.status).toBe(404);
    expect(await search.json()).toMatchObject({
      code: "competitions.not_found",
      messageKey: "errors.competitions.not_found",
    });
  });
});
