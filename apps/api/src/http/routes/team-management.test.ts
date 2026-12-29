import { createOrganizationCompetitionFixture } from "@/http/organization-competition.fixture.ts";
import {
  addCompetitionParticipantResponseSchema,
  getMyPlayerProfileResponseSchema,
} from "@futrob/api-contracts";
import { describe, expect, it } from "vite-plus/test";
import {
  buildApp,
  onboardingCompetition,
  serviceHeaders,
  stubFetch,
} from "@/http/http-app.harness.ts";
import { parseResponse } from "@/http/parse-response.ts";

describe("apps/api http team-management", () => {
  it("returns a tenant-scoped management list and detail", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-team-management-organizer";
    const player = "actor-team-management-player";

    const orgCreated = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        name: "Management Org",
        competition: onboardingCompetition,
        gameAccount: null,
      }),
    });
    const orgBody = orgCreated;
    const organizationId = orgBody.organizationId;
    const competitionId = orgBody.competition.competition.id;

    const playerOnboarding = await app.request("/v1/identity/onboarding/player", {
      method: "POST",
      headers: serviceHeaders(player),
      body: JSON.stringify({
        gameAccount: {
          identifier: "Capitana10",
          platform: "playstation",
          gameEdition: "FC 26",
        },
      }),
    });
    expect(playerOnboarding.status).toBe(200);
    const profile = await parseResponse(
      getMyPlayerProfileResponseSchema,
      await app.request("/v1/players/me", { headers: serviceHeaders(player) }),
    );

    const participant = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionId}/participants`,
      {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({
          kind: "new-team",
          name: "Barranco FC",
          creationKey: "management:barranco",
        }),
      },
    );
    expect(participant.status).toBe(201);
    const entry = await parseResponse(addCompetitionParticipantResponseSchema, participant);

    const added = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionId}/teams/${entry.teamId}/roster`,
      {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({
          playerProfileId: profile.profile!.id,
          gameAccountId: profile.gameAccounts[0]?.id,
          role: "captain",
        }),
      },
    );
    expect(added.status).toBe(201);

    const list = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionId}/team-management?limit=1`,
      { headers: serviceHeaders(organizer) },
    );
    expect(list.status).toBe(200);
    expect(await list.json()).toMatchObject({
      items: [
        {
          team: { id: entry.teamId, name: "Barranco FC" },
          entry: { id: entry.id, status: "approved" },
          roster: { state: "open", memberCount: 1, maxSize: 11, lockedAt: null },
          externalClub: null,
        },
      ],
      nextCursor: null,
    });

    const detail = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionId}/team-management/${entry.teamId}`,
      { headers: serviceHeaders(organizer) },
    );
    expect(detail.status).toBe(200);
    expect(await detail.json()).toMatchObject({
      members: [
        {
          membership: { role: "captain" },
          presentation: {
            displayName: "Capitana10",
            avatarUrl: null,
            gameAccount: { platform: "playstation", gameEdition: "FC 26" },
          },
        },
      ],
    });

    const outsider = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionId}/team-management`,
      { headers: serviceHeaders("actor-team-management-outsider") },
    );
    expect(outsider.status).toBe(404);
    expect(await outsider.json()).toMatchObject({
      code: "competitions.not_found",
      messageKey: "errors.competitions.not_found",
    });
  });
});
