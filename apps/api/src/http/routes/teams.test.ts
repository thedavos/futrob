import { createOrganizationCompetitionFixture } from "@/http/organization-competition.fixture.ts";
import {
  acceptRosterInvitationResponseSchema,
  applyToCompetitionResponseSchema,
  listRosterResponseSchema,
  createRosterInvitationResponseSchema,
  addToRosterResponseSchema,
  createTeamResponseSchema,
  getMyPlayerProfileResponseSchema,
} from "@futrob/api-contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import clubInfoFixture from "@/adapters/game-data/ea-clubs/fixtures/club-info.json";
import {
  buildApp,
  buildAppWithModules,
  createFetch,
  onboardingCompetition,
  serviceHeaders,
  stubFetch,
} from "@/http/http-app.harness.ts";
import { parseResponse } from "@/http/parse-response.ts";

describe("apps/api http teams", () => {
  it("teams: creates entry, roster across competitions, active preference, and rejects same-competition conflict", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-roster-org";
    const player = "actor-roster-player";

    const orgCreated = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        name: "Roster Org",
        competition: onboardingCompetition,
        gameAccount: null,
      }),
    });
    const orgBody = orgCreated;
    const organizationId = orgBody.organizationId;
    const competitionA = orgBody.competition.competition.id;

    await app.request("/v1/identity/onboarding/player", {
      method: "POST",
      headers: serviceHeaders(player),
      body: JSON.stringify({
        gameAccount: {
          identifier: "gamer23",
          platform: "nintendo-switch-1",
          gameEdition: "FC 26",
        },
      }),
    });
    const profileRes = await app.request("/v1/players/me", {
      headers: serviceHeaders(player),
    });
    const profileBody = await parseResponse(getMyPlayerProfileResponseSchema, profileRes);

    const teamA = await app.request(`/v1/organizations/${organizationId}/teams`, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({ name: "Alpha", creationKey: "team:alpha" }),
    });
    expect(teamA.status).toBe(201);
    const teamABody = await parseResponse(createTeamResponseSchema, teamA);

    const teamB = await app.request(`/v1/organizations/${organizationId}/teams`, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({ name: "Beta", creationKey: "team:beta" }),
    });
    const teamBBody = await parseResponse(createTeamResponseSchema, teamB);

    const entryA = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionA}/participants`,
      {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ kind: "existing-team", teamId: teamABody.id }),
      },
    );
    expect(entryA.status).toBe(201);

    const rosterA = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionA}/teams/${teamABody.id}/roster`,
      {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({
          playerProfileId: profileBody.profile!.id,
          gameAccountId: profileBody.gameAccounts[0]?.id,
          role: "player",
        }),
      },
    );
    expect(rosterA.status).toBe(201);
    const rosterABody = await parseResponse(addToRosterResponseSchema, rosterA);

    const conflict = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionA}/teams/${teamBBody.id}/roster`,
      {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({
          playerProfileId: profileBody.profile!.id,
          role: "player",
        }),
      },
    );
    // Team B is not a participant yet; the contextual resolver rejects the chain.
    const entryB = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionA}/participants`,
      {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ kind: "existing-team", teamId: teamBBody.id }),
      },
    );
    expect(entryB.status).toBe(201);
    const conflictAfterEntry = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionA}/teams/${teamBBody.id}/roster`,
      {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({
          playerProfileId: profileBody.profile!.id,
          role: "player",
        }),
      },
    );
    expect(conflict.status).toBe(403);
    expect(conflictAfterEntry.status).toBe(409);
    expect(await conflictAfterEntry.json()).toMatchObject({
      code: "teams.roster_competition_conflict",
    });

    const active = await app.request("/v1/players/me/active-team", {
      method: "PUT",
      headers: serviceHeaders(player),
      body: JSON.stringify({ rosterMembershipId: rosterABody.id }),
    });
    expect(active.status).toBe(200);

    const mine = await app.request("/v1/players/me/teams", {
      headers: serviceHeaders(player),
    });
    expect(mine.status).toBe(200);
    expect(await mine.json()).toMatchObject({
      activeRosterMembershipId: rosterABody.id,
      teams: [
        {
          team: { id: teamABody.id },
          competitionName: onboardingCompetition.name,
          active: true,
        },
      ],
    });

    const forbidden = await app.request(`/v1/organizations/${organizationId}/teams`, {
      method: "POST",
      headers: serviceHeaders(player),
      body: JSON.stringify({ name: "No" }),
    });
    expect(forbidden.status).toBe(403);

    const club = await app.request(
      `/v1/organizations/${organizationId}/teams/${teamABody.id}/external-club`,
      {
        method: "PUT",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({
          providerKey: "ea-clubs",
          externalClubId: "club-1",
          externalClubName: "Alpha Club",
          platform: "ps5",
          gameEdition: "FC 26",
        }),
      },
    );
    expect(club.status).toBe(200);
    expect(await club.json()).toEqual({
      teamId: teamABody.id,
      providerKey: "ea-clubs",
      externalClubId: "club-1",
      externalClubName: "Alpha Club",
      platform: "ps5",
      gameEdition: "FC 26",
    });

    const listed = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionA}/teams/${teamABody.id}/roster`,
      { headers: serviceHeaders(organizer) },
    );
    expect(listed.status).toBe(200);
    expect(await listed.json()).toMatchObject({
      memberships: [{ id: rosterABody.id, role: "player" }],
    });

    const closed = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionA}/teams/${teamABody.id}/roster/close`,
      { method: "POST", headers: serviceHeaders(organizer) },
    );
    expect(closed.status).toBe(200);
    expect(await closed.json()).toMatchObject({
      teamId: teamABody.id,
      lockedAt: expect.any(String),
    });

    await app.request("/v1/identity/onboarding/player", {
      method: "POST",
      headers: serviceHeaders("actor-roster-locked"),
      body: JSON.stringify({
        gameAccount: {
          identifier: "locked23",
          platform: "nintendo-switch-1",
          gameEdition: "FC 26",
        },
      }),
    });
    const lockedProfile = await app.request("/v1/players/me", {
      headers: serviceHeaders("actor-roster-locked"),
    });
    const lockedProfileBody = await parseResponse(getMyPlayerProfileResponseSchema, lockedProfile);
    const addWhileLocked = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionA}/teams/${teamABody.id}/roster`,
      {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({
          playerProfileId: lockedProfileBody.profile!.id,
          role: "player",
        }),
      },
    );
    expect(addWhileLocked.status).toBe(409);
    expect(await addWhileLocked.json()).toMatchObject({ code: "teams.roster_locked" });
  });

  it("teams: creates and accepts a roster invitation", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-roster-invite-org";
    const player = "actor-roster-invite-player";

    const orgCreated = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        name: "Roster Invite Org",
        competition: onboardingCompetition,
        gameAccount: null,
      }),
    });
    const orgBody = orgCreated;
    const organizationId = orgBody.organizationId;
    const competitionId = orgBody.competition.competition.id;

    const teamRes = await app.request(`/v1/organizations/${organizationId}/teams`, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({ name: "Invite FC", creationKey: "team:invite" }),
    });
    expect(teamRes.status).toBe(201);
    const teamBody = await parseResponse(createTeamResponseSchema, teamRes);

    const entry = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionId}/participants`,
      {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ kind: "existing-team", teamId: teamBody.id }),
      },
    );
    expect(entry.status).toBe(201);

    const invitation = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionId}/teams/${teamBody.id}/roster-invitations`,
      {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ role: "player" }),
      },
    );
    expect(invitation.status).toBe(201);
    const { token } = await parseResponse(createRosterInvitationResponseSchema, invitation);

    const accepted = await app.request("/v1/roster-invitations/accept", {
      method: "POST",
      headers: serviceHeaders(player),
      body: JSON.stringify({ token }),
    });
    expect(accepted.status).toBe(201);
    const membership = await parseResponse(acceptRosterInvitationResponseSchema, accepted);
    expect(membership).toMatchObject({ teamId: teamBody.id, role: "player" });

    const discoverable = await app.request("/v1/competitions/mine", {
      headers: serviceHeaders(player),
    });
    expect(discoverable.status).toBe(200);
    expect(await discoverable.json()).toMatchObject({
      competitions: [
        {
          competition: { id: competitionId, organizationId },
          role: "player",
        },
      ],
    });

    const acceptedAgain = await app.request("/v1/roster-invitations/accept", {
      method: "POST",
      headers: serviceHeaders(player),
      body: JSON.stringify({ token }),
    });
    expect(acceptedAgain.status).toBe(201);
    expect(await acceptedAgain.json()).toEqual(membership);

    const roster = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionId}/teams/${teamBody.id}/roster`,
      { headers: serviceHeaders(organizer) },
    );
    expect(await roster.json()).toMatchObject({
      memberships: [{ teamId: teamBody.id, role: "player" }],
    });
  });

  it("teams: keeps a rejected entry's roster readable and blocks every roster write", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-rejected-roster-org";
    const applicant = "actor-rejected-roster-captain";
    const created = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        name: "Rejected Roster Org",
        competition: onboardingCompetition,
        gameAccount: null,
      }),
    });
    const competitionId = created.competition.competition.id;
    const base = `/v1/organizations/${created.organizationId}/competitions/${competitionId}`;
    const opened = await app.request(`${base}/registration/open`, {
      method: "POST",
      headers: serviceHeaders(organizer),
    });
    expect(opened.status).toBe(200);
    const application = await parseResponse(
      applyToCompetitionResponseSchema,
      await app.request(`/v1/competitions/explore/${competitionId}/application`, {
        method: "POST",
        headers: serviceHeaders(applicant),
        body: JSON.stringify({ teamName: "Rechazados", creationKey: "rejected-roster-key" }),
      }),
    );
    const rejected = await app.request(`${base}/entries/${application.entryId}/reject`, {
      method: "POST",
      headers: serviceHeaders(organizer),
    });
    expect(rejected.status).toBe(200);

    const rosterPath = `${base}/teams/${application.teamId}/roster`;
    const roster = await parseResponse(
      listRosterResponseSchema,
      await app.request(rosterPath, { headers: serviceHeaders(organizer) }),
    );
    const captain = roster.memberships.find((member) => member.role === "captain");
    expect(captain).toBeDefined();

    const writes = await Promise.all([
      app.request(`${rosterPath}/close`, { method: "POST", headers: serviceHeaders(organizer) }),
      app.request(`${rosterPath}/open`, { method: "POST", headers: serviceHeaders(organizer) }),
      app.request(`${rosterPath}/${captain!.id}`, {
        method: "PATCH",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ role: "player" }),
      }),
    ]);
    for (const write of writes) {
      expect(write.status).toBe(409);
      expect(await write.json()).toMatchObject({ code: "teams.roster_entry_inactive" });
    }
  });

  it("associates a personal EA club through players/me/external-club", async () => {
    let infoCalls = 0;
    const app = buildApp(
      createFetch((url) => {
        if (url.includes("/clubs/info")) infoCalls += 1;
        return Response.json(clubInfoFixture);
      }),
    );
    const actor = "actor-associate-club";

    await app.request("/v1/identity/onboarding/player", {
      method: "POST",
      headers: serviceHeaders(actor),
      body: JSON.stringify({ gameAccount: null }),
    });

    const associated = await app.request("/v1/players/me/external-club", {
      method: "POST",
      headers: serviceHeaders(actor),
      body: JSON.stringify({
        providerKey: "ea-clubs",
        externalClubId: "10754",
        platform: "common-gen5",
        gameEdition: "fc26",
        name: "Cuervos FC1",
        imageUrl: "https://example.com/cuervos.png",
      }),
    });
    expect(associated.status).toBe(201);
    expect(infoCalls).toBe(0);
    expect(await associated.json()).toMatchObject({
      externalClub: {
        externalClubId: "10754",
        externalClubName: "Cuervos FC1",
        platform: "common-gen5",
        gameEdition: "fc26",
        imageUrl: "https://example.com/cuervos.png",
      },
    });

    const profile = await app.request("/v1/players/me", {
      headers: serviceHeaders(actor),
    });
    expect(await profile.json()).toMatchObject({
      externalClubs: [{ externalClubId: "10754", externalClubName: "Cuervos FC1" }],
    });
    expect(infoCalls).toBe(0);
  });

  it("resolves competition names in batch for players/me/teams and falls back to null when a draft is deleted", async () => {
    const { app, modules } = buildAppWithModules(stubFetch);
    const organizerA = "actor-batch-comp-org-a";
    const organizerB = "actor-batch-comp-org-b";
    const player = "actor-batch-comp-player";

    const orgA = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(organizerA),
      body: JSON.stringify({
        name: "Batch Org A",
        competition: { ...onboardingCompetition, name: "Liga Apertura 2026" },
        gameAccount: null,
      }),
    });
    const orgB = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(organizerB),
      body: JSON.stringify({
        name: "Batch Org B",
        competition: { ...onboardingCompetition, name: "Copa Nocturna 2026" },
        gameAccount: null,
      }),
    });

    await app.request("/v1/identity/onboarding/player", {
      method: "POST",
      headers: serviceHeaders(player),
      body: JSON.stringify({ gameAccount: null }),
    });
    const profileRes = await app.request("/v1/players/me", {
      headers: serviceHeaders(player),
    });
    const profileBody = await parseResponse(getMyPlayerProfileResponseSchema, profileRes);

    for (const { organizer, organizationId, competitionId, teamName, creationKey } of [
      {
        organizer: organizerA,
        organizationId: orgA.organizationId,
        competitionId: orgA.competition.competition.id,
        teamName: "Cuervos FC",
        creationKey: "batch:team-cuervos",
      },
      {
        organizer: organizerB,
        organizationId: orgB.organizationId,
        competitionId: orgB.competition.competition.id,
        teamName: "Fera FC",
        creationKey: "batch:team-fera",
      },
    ]) {
      const teamRes = await app.request(`/v1/organizations/${organizationId}/teams`, {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ name: teamName, creationKey }),
      });
      const teamBody = await parseResponse(createTeamResponseSchema, teamRes);
      const entry = await app.request(
        `/v1/organizations/${organizationId}/competitions/${competitionId}/participants`,
        {
          method: "POST",
          headers: serviceHeaders(organizer),
          body: JSON.stringify({ kind: "existing-team", teamId: teamBody.id }),
        },
      );
      expect(entry.status).toBe(201);
      const roster = await app.request(
        `/v1/organizations/${organizationId}/competitions/${competitionId}/teams/${teamBody.id}/roster`,
        {
          method: "POST",
          headers: serviceHeaders(organizer),
          body: JSON.stringify({
            playerProfileId: profileBody.profile!.id,
            role: "player",
          }),
        },
      );
      expect(roster.status).toBe(201);
    }

    const batchSpy = vi.spyOn(modules.competitions.repository, "findNamesByIds");
    const beforeDelete = await app.request("/v1/players/me/teams", {
      headers: serviceHeaders(player),
    });
    expect(beforeDelete.status).toBe(200);
    expect(batchSpy).toHaveBeenCalledTimes(1);
    const beforeBody = (await beforeDelete.json()) as {
      teams: {
        membership: { competitionId: string };
        team: { name: string };
        competitionName?: string | null;
      }[];
    };
    // Two organizations, membership order kept.
    expect(beforeBody.teams.map((item) => item.team.name)).toEqual(["Cuervos FC", "Fera FC"]);
    expect(
      new Map(
        beforeBody.teams.map((item) => [item.membership.competitionId, item.competitionName]),
      ),
    ).toEqual(
      new Map([
        [orgA.competition.competition.id, "Liga Apertura 2026"],
        [orgB.competition.competition.id, "Copa Nocturna 2026"],
      ]),
    );

    const deleted = await app.request(
      `/v1/organizations/${orgB.organizationId}/competitions/${orgB.competition.competition.id}`,
      {
        method: "DELETE",
        headers: serviceHeaders(organizerB),
      },
    );
    expect(deleted.status).toBe(204);

    const afterDelete = await app.request("/v1/players/me/teams", {
      headers: serviceHeaders(player),
    });
    expect(afterDelete.status).toBe(200);
    const afterBody = (await afterDelete.json()) as {
      teams: { membership: { competitionId: string }; competitionName?: string | null }[];
    };
    expect(
      new Map(afterBody.teams.map((item) => [item.membership.competitionId, item.competitionName])),
    ).toEqual(
      new Map([
        [orgA.competition.competition.id, "Liga Apertura 2026"],
        [orgB.competition.competition.id, null],
      ]),
    );
  });
});
