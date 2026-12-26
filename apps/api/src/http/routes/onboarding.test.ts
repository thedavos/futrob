import { createOrganizationCompetitionFixture } from "@/http/organization-competition.fixture.ts";
import {
  completeOrganizationOnboardingResponseSchema,
  completePlayerOnboardingResponseSchema,
  createInvitationResponseSchema,
  getMeBootstrapResponseSchema,
  getMyPlayerProfileResponseSchema,
  listMyMembershipsResponseSchema,
} from "@futrob/api-contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import clubInfoFixture from "@/adapters/game-data/ea-clubs/fixtures/club-info.json";
import {
  buildApp,
  createFetch,
  onboardingCompetition,
  serviceHeaders,
  stubFetch,
} from "@/http/http-app.harness.ts";
import { parseResponse } from "@/http/parse-response.ts";

describe("apps/api http onboarding", () => {
  it("includes request correlation on onboarding authentication errors", async () => {
    const requestId = "c0d7d9f3-e73b-4ccf-8780-7f647356f506";
    const app = buildApp(stubFetch);

    const res = await app.request("/v1/identity/onboarding", {
      headers: { "X-Request-ID": requestId },
    });

    expect(res.status).toBe(401);
    expect(res.headers.get("x-request-id")).toBe(requestId);
    expect(await res.json()).toMatchObject({ code: "api.unauthorized", requestId });
  });

  it("onboarding: retries organization completion without duplicating it", async () => {
    const app = buildApp(stubFetch);
    const actor = "actor-idempotent-organizer";
    const request = () =>
      app.request("/v1/identity/onboarding/organization", {
        method: "POST",
        headers: serviceHeaders(actor),
        body: JSON.stringify({
          name: "Liga Única",
          timeZone: "America/Lima",
          gameAccount: {
            identifier: "OrganizerEA",
            platform: "xbox",
            gameEdition: "FC 27",
          },
        }),
      });

    const first = await request();
    const retried = await request();
    const firstBody = await parseResponse(completeOrganizationOnboardingResponseSchema, first);
    const retriedBody = await parseResponse(completeOrganizationOnboardingResponseSchema, retried);
    expect(retriedBody.organizationId).toBe(firstBody.organizationId);
    expect(retriedBody).toMatchObject({
      destination: { kind: "organization" },
      timeZone: "America/Lima",
      gameAccount: { identifier: "OrganizerEA" },
    });
    const competitions = await app.request(
      `/v1/organizations/${firstBody.organizationId}/competitions`,
      { headers: serviceHeaders(actor) },
    );
    expect(await competitions.json()).toEqual({ competitions: [], organizationTeamsCount: 0 });

    const mine = await app.request("/v1/organizations/mine", {
      headers: serviceHeaders(actor),
    });
    const mineBody = await parseResponse(listMyMembershipsResponseSchema, mine);
    expect(mineBody.memberships).toHaveLength(1);

    const profile = await app.request("/v1/players/me", {
      headers: serviceHeaders(actor),
    });
    const profileBody = await parseResponse(getMyPlayerProfileResponseSchema, profile);
    expect(profileBody.gameAccounts).toHaveLength(1);

    const status = await app.request("/v1/identity/onboarding", {
      headers: serviceHeaders(actor),
    });
    expect(await status.json()).toMatchObject({
      completed: true,
      path: "organization",
      version: 4,
    });
  });

  it("onboarding: requires completion before personal destination and persists progress", async () => {
    const app = buildApp(stubFetch);
    const actor = "actor-personal";

    const initialStatus = await app.request("/v1/identity/onboarding", {
      headers: serviceHeaders(actor),
    });
    expect(initialStatus.status).toBe(200);
    expect(await initialStatus.json()).toEqual({
      completed: false,
      completedAt: null,
      version: null,
      path: null,
      currentStep: "intention",
    });

    const retiredStep = await app.request("/v1/identity/onboarding", {
      method: "PATCH",
      headers: serviceHeaders(actor),
      body: JSON.stringify({ path: "player", currentStep: "team" }),
    });
    expect(retiredStep.status).toBe(400);

    const progress = await app.request("/v1/identity/onboarding", {
      method: "PATCH",
      headers: serviceHeaders(actor),
      body: JSON.stringify({ path: "player", currentStep: "club" }),
    });
    expect(progress.status).toBe(200);
    expect(await progress.json()).toEqual({
      completed: false,
      completedAt: null,
      version: null,
      path: "player",
      currentStep: "club",
    });

    const resumed = await app.request("/v1/identity/onboarding", {
      headers: serviceHeaders(actor),
    });
    expect(await resumed.json()).toMatchObject({
      completed: false,
      path: "player",
      currentStep: "club",
    });

    const initialDestination = await app.request("/v1/organizations/post-auth-destination", {
      headers: serviceHeaders(actor),
    });
    expect(await initialDestination.json()).toMatchObject({
      destination: { kind: "onboarding" },
    });

    const completed = await app.request("/v1/identity/onboarding/player", {
      method: "POST",
      headers: serviceHeaders(actor),
      body: JSON.stringify({ gameAccount: null }),
    });
    expect(completed.status).toBe(200);
    expect(await completed.json()).toMatchObject({
      destination: "personal",
      gameAccount: null,
      externalClubs: [],
    });

    const personalDestination = await app.request("/v1/organizations/post-auth-destination", {
      headers: serviceHeaders(actor),
    });
    expect(await personalDestination.json()).toMatchObject({
      destination: { kind: "personal" },
    });
  });

  it("onboarding: a stale entry write does not rewind a chosen path", async () => {
    const app = buildApp(stubFetch);
    const actor = "actor-stale-entry";
    const save = (path: string | null, currentStep: string) =>
      app.request("/v1/identity/onboarding", {
        method: "PATCH",
        headers: serviceHeaders(actor),
        body: JSON.stringify({ path, currentStep }),
      });

    await save(null, "intention");
    await save("player", "game-account");
    const stale = await save(null, "intention");

    expect(stale.status).toBe(200);
    expect(await stale.json()).toMatchObject({ path: "player", currentStep: "game-account" });
    const status = await app.request("/v1/identity/onboarding", {
      headers: serviceHeaders(actor),
    });
    expect(await status.json()).toMatchObject({ path: "player", currentStep: "game-account" });
  });

  it("onboarding: completes the player path with an idempotent EA game account", async () => {
    const app = buildApp(stubFetch);
    const actor = "actor-player-profile";
    const body = JSON.stringify({
      gameAccount: {
        identifier: "Gamer23",
        platform: "nintendo-switch-2",
        gameEdition: "FC 26",
      },
    });

    const completed = await app.request("/v1/identity/onboarding/player", {
      method: "POST",
      headers: serviceHeaders(actor),
      body,
    });
    expect(completed.status).toBe(200);
    expect(await completed.json()).toMatchObject({
      destination: "personal",
      externalClubAssociation: "skipped",
      gameAccount: {
        identifier: "Gamer23",
        platform: "nintendo-switch-2",
        gameEdition: "FC 26",
      },
    });

    const retried = await app.request("/v1/identity/onboarding/player", {
      method: "POST",
      headers: serviceHeaders(actor),
      body,
    });
    expect(retried.status).toBe(200);

    const profile = await app.request("/v1/players/me", {
      headers: serviceHeaders(actor),
    });
    const profileBody = await parseResponse(getMyPlayerProfileResponseSchema, profile);
    expect(profileBody.gameAccounts).toHaveLength(1);

    const status = await app.request("/v1/identity/onboarding", {
      headers: serviceHeaders(actor),
    });
    expect(await status.json()).toMatchObject({ completed: true, path: "player" });
  });

  it("onboarding: re-resolves a player club association and ignores forged names", async () => {
    const app = buildApp(
      createFetch((url) => {
        expect(url).toContain("/clubs/info");
        expect(url).toContain("clubIds=10754");
        return Response.json(clubInfoFixture);
      }),
    );
    const actor = "actor-player-club";

    const completed = await app.request("/v1/identity/onboarding/player", {
      method: "POST",
      headers: serviceHeaders(actor),
      body: JSON.stringify({
        gameAccount: null,
        externalClub: {
          providerKey: "ea-clubs",
          externalClubId: "10754",
          platform: "common-gen5",
          gameEdition: "fc26",
        },
      }),
    });
    expect(completed.status).toBe(200);
    expect(await completed.json()).toMatchObject({
      destination: "personal",
      externalClubAssociation: "associated",
      externalClubs: [
        {
          externalClubId: "10754",
          externalClubName: "Fera Enjaulada",
          platform: "common-gen5",
          gameEdition: "fc26",
          imageUrl:
            "https://eafc26.content.easports.com/fc/fltOnlineAssets/26E4D4D6-8DBB-4A9A-BD99-9C47D3AA341D/2026/fcweb/crests/256x256/l99160122.png",
        },
      ],
    });

    const profile = await app.request("/v1/players/me", {
      headers: serviceHeaders(actor),
    });
    expect(await profile.json()).toMatchObject({
      externalClubs: [
        {
          externalClubId: "10754",
          externalClubName: "Fera Enjaulada",
          imageUrl:
            "https://eafc26.content.easports.com/fc/fltOnlineAssets/26E4D4D6-8DBB-4A9A-BD99-9C47D3AA341D/2026/fcweb/crests/256x256/l99160122.png",
        },
      ],
    });
  });

  it("onboarding: completes the player path without the club when EA is unavailable", async () => {
    const requestedUrls: string[] = [];
    const app = buildApp(
      createFetch((url) => {
        requestedUrls.push(url);
        return new Response("upstream unavailable", { status: 503 });
      }),
    );
    const actor = "actor-player-ea-down";

    const completed = await app.request("/v1/identity/onboarding/player", {
      method: "POST",
      headers: serviceHeaders(actor),
      body: JSON.stringify({
        gameAccount: { identifier: "Gamer23", platform: "playstation", gameEdition: "FC 26" },
        externalClub: {
          providerKey: "ea-clubs",
          externalClubId: "10754",
          platform: "common-gen5",
          gameEdition: "fc26",
        },
      }),
    });
    expect(requestedUrls.some((url) => url.includes("/clubs/info"))).toBe(true);
    expect(completed.status).toBe(200);
    const body = await parseResponse(completePlayerOnboardingResponseSchema, completed);
    expect(body).toMatchObject({
      destination: "personal",
      externalClubAssociation: "failed",
      externalClubs: [],
      gameAccount: { identifier: "Gamer23", platform: "playstation", gameEdition: "FC 26" },
    });

    const profile = await app.request("/v1/players/me", { headers: serviceHeaders(actor) });
    const profileBody = await parseResponse(getMyPlayerProfileResponseSchema, profile);
    expect(profileBody.externalClubs).toEqual([]);
    expect(profileBody.gameAccounts).toHaveLength(1);

    const status = await app.request("/v1/identity/onboarding", {
      headers: serviceHeaders(actor),
    });
    expect(await status.json()).toMatchObject({ completed: true, path: "player" });
  });

  it("onboarding: does not complete when the external club cannot be resolved", async () => {
    const app = buildApp(createFetch(() => Response.json({})));
    const actor = "actor-player-missing-club";

    const completed = await app.request("/v1/identity/onboarding/player", {
      method: "POST",
      headers: serviceHeaders(actor),
      body: JSON.stringify({
        externalClub: {
          providerKey: "ea-clubs",
          externalClubId: "missing-club",
          platform: "ps5",
          gameEdition: "fc26",
        },
      }),
    });
    expect(completed.status).toBe(404);
    expect(await completed.json()).toMatchObject({
      code: "game_data.external_club_not_found",
    });

    const status = await app.request("/v1/identity/onboarding", {
      headers: serviceHeaders(actor),
    });
    expect(await status.json()).toMatchObject({ completed: false });
  });

  it("onboarding: accepts an invitation and completes the invitation path", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-inviting-organizer";
    const player = "actor-invited-player";

    const created = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        name: "Liga Invitación",
        competition: onboardingCompetition,
        gameAccount: null,
      }),
    });
    const { organizationId, competition } = created;
    const competitionId = competition.competition.id;
    const organizationInvitation = await app.request(
      `/v1/organizations/${organizationId}/invitations`,
      {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ role: "staff" }),
      },
    );
    const organizationToken = await parseResponse(
      createInvitationResponseSchema,
      organizationInvitation,
    );
    const rejectedOrganizationInvitation = await app.request("/v1/identity/onboarding/invitation", {
      method: "POST",
      headers: serviceHeaders("actor-with-organization-invite"),
      body: JSON.stringify({ token: organizationToken.token }),
    });
    expect(rejectedOrganizationInvitation.status).toBe(400);
    expect(await rejectedOrganizationInvitation.json()).toMatchObject({
      code: "organizations.invitation_invalid",
    });

    const invitation = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionId}/invitations`,
      {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ role: "player" }),
      },
    );
    expect(invitation.status).toBe(201);
    const { token } = await parseResponse(createInvitationResponseSchema, invitation);

    const completed = await app.request("/v1/identity/onboarding/invitation", {
      method: "POST",
      headers: serviceHeaders(player),
      body: JSON.stringify({ token }),
    });
    expect(completed.status).toBe(200);
    expect(await completed.json()).toMatchObject({
      organizationId,
      role: "member",
      competitionRole: "player",
      competitionId,
      competitionName: "Copa Inicial",
      profile: { id: expect.any(String) },
      gameAccount: null,
      destination: { kind: "competition", organizationId, competitionId },
    });

    const profile = await app.request("/v1/players/me", {
      headers: serviceHeaders(player),
    });
    expect(await profile.json()).toMatchObject({
      profile: { id: expect.any(String) },
      gameAccounts: [],
    });

    const status = await app.request("/v1/identity/onboarding", {
      headers: serviceHeaders(player),
    });
    expect(await status.json()).toMatchObject({ completed: true, path: "invitation" });

    const acceptedAgain = await app.request("/v1/competitions/invitations/accept", {
      method: "POST",
      headers: serviceHeaders(player),
      body: JSON.stringify({ token }),
    });
    expect(acceptedAgain.status).toBe(200);
    expect(await acceptedAgain.json()).toMatchObject({
      competitionId,
      competitionName: "Copa Inicial",
      destination: { kind: "competition", organizationId, competitionId },
    });
  });

  it("onboarding: previews a competition invitation without consuming it", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-preview-organizer";
    const player = "actor-preview-player";
    const created = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        name: "Liga Preview",
        competition: onboardingCompetition,
        gameAccount: null,
      }),
    });
    const { organizationId, competition } = created;
    const competitionId = competition.competition.id;
    const invitation = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionId}/invitations`,
      {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ role: "player" }),
      },
    );
    const { token } = await parseResponse(createInvitationResponseSchema, invitation);

    const unauthorizedPreview = await app.request("/v1/identity/onboarding/invitation/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    expect(unauthorizedPreview.status).toBe(401);
    expect(await unauthorizedPreview.json()).toMatchObject({ code: "api.unauthorized" });

    const preview = await app.request("/v1/identity/onboarding/invitation/preview", {
      method: "POST",
      headers: serviceHeaders(player),
      body: JSON.stringify({ token: ` ${token} ` }),
    });

    expect(preview.status).toBe(200);
    expect(await preview.json()).toMatchObject({
      organizationId,
      organizationName: "Liga Preview",
      competitionId,
      competitionName: "Copa Inicial",
      competitionRole: "player",
      expiresAt: expect.any(String),
    });
    expect(
      await (
        await app.request("/v1/identity/onboarding", { headers: serviceHeaders(player) })
      ).json(),
    ).toMatchObject({ completed: false });
    expect(
      await (
        await app.request("/v1/competitions/mine", { headers: serviceHeaders(player) })
      ).json(),
    ).toMatchObject({ competitions: [] });

    const completed = await app.request("/v1/identity/onboarding/invitation", {
      method: "POST",
      headers: serviceHeaders(player),
      body: JSON.stringify({ token }),
    });
    expect(completed.status).toBe(200);
  });

  it("onboarding: rejects a lost invitation claim without completing the path", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-claim-organizer";
    const winner = "actor-claim-winner";
    const loser = "actor-claim-loser";

    const created = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        name: "Liga Claim Race",
        competition: onboardingCompetition,
        gameAccount: null,
      }),
    });
    const { organizationId, competition } = created;
    const competitionId = competition.competition.id;

    const invitation = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionId}/invitations`,
      {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ role: "player" }),
      },
    );
    expect(invitation.status).toBe(201);
    const { token } = await parseResponse(createInvitationResponseSchema, invitation);

    const loserPreview = await app.request("/v1/identity/onboarding/invitation/preview", {
      method: "POST",
      headers: serviceHeaders(loser),
      body: JSON.stringify({ token }),
    });
    expect(loserPreview.status).toBe(200);

    const won = await app.request("/v1/identity/onboarding/invitation", {
      method: "POST",
      headers: serviceHeaders(winner),
      body: JSON.stringify({ token }),
    });
    expect(won.status).toBe(200);

    const lost = await app.request("/v1/identity/onboarding/invitation", {
      method: "POST",
      headers: serviceHeaders(loser),
      body: JSON.stringify({ token }),
    });
    expect(lost.status).toBe(400);
    expect(await lost.json()).toMatchObject({
      code: "organizations.invitation_invalid",
    });

    const loserStatus = await app.request("/v1/identity/onboarding", {
      headers: serviceHeaders(loser),
    });
    expect(await loserStatus.json()).toMatchObject({ completed: false });

    const loserProfile = await app.request("/v1/players/me", {
      headers: serviceHeaders(loser),
    });
    expect(loserProfile.status).toBe(200);
    expect(await loserProfile.json()).toMatchObject({
      profile: null,
      gameAccounts: [],
    });
  });

  it("onboarding: rejects missing and expired invitations with typed codes", async () => {
    const app = buildApp(stubFetch);
    const organizer = "actor-typed-invite-organizer";
    const missingActor = "actor-typed-invite-missing";
    const expiredActor = "actor-typed-invite-expired";

    const missing = await app.request("/v1/identity/onboarding/invitation", {
      method: "POST",
      headers: serviceHeaders(missingActor),
      body: JSON.stringify({ token: "does-not-exist" }),
    });
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({
      code: "organizations.invitation_not_found",
    });
    expect(
      await (
        await app.request("/v1/identity/onboarding", {
          headers: serviceHeaders(missingActor),
        })
      ).json(),
    ).toMatchObject({ completed: false });

    const created = await createOrganizationCompetitionFixture(app, {
      method: "POST",
      headers: serviceHeaders(organizer),
      body: JSON.stringify({
        name: "Liga Expirada",
        competition: onboardingCompetition,
        gameAccount: null,
      }),
    });
    const { organizationId, competition } = created;
    const invitation = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competition.competition.id}/invitations`,
      {
        method: "POST",
        headers: serviceHeaders(organizer),
        body: JSON.stringify({ role: "player", expiresInMs: 1 }),
      },
    );
    expect(invitation.status).toBe(201);
    const { token } = await parseResponse(createInvitationResponseSchema, invitation);
    await new Promise((resolve) => setTimeout(resolve, 5));

    const expired = await app.request("/v1/identity/onboarding/invitation", {
      method: "POST",
      headers: serviceHeaders(expiredActor),
      body: JSON.stringify({ token }),
    });
    expect(expired.status).toBe(400);
    expect(await expired.json()).toMatchObject({
      code: "organizations.invitation_expired",
    });
    expect(
      await (
        await app.request("/v1/identity/onboarding", {
          headers: serviceHeaders(expiredActor),
        })
      ).json(),
    ).toMatchObject({ completed: false });
  });

  it("onboarding: rejects a different path after completion without creating side effects", async () => {
    const app = buildApp(stubFetch);
    const actor = "actor-completed-player";
    await app.request("/v1/identity/onboarding/player", {
      method: "POST",
      headers: serviceHeaders(actor),
      body: JSON.stringify({ gameAccount: null }),
    });

    const conflicting = await app.request("/v1/identity/onboarding/organization", {
      method: "POST",
      headers: serviceHeaders(actor),
      body: JSON.stringify({
        name: "No debe existir",
        timeZone: "America/Lima",
        gameAccount: null,
      }),
    });
    expect(conflicting.status).toBe(409);
    expect(await conflicting.json()).toMatchObject({
      code: "identity.onboarding_path_conflict",
    });

    const mine = await app.request("/v1/organizations/mine", {
      headers: serviceHeaders(actor),
    });
    expect(await mine.json()).toEqual({ memberships: [] });
  });

  it("onboarding: rejects a player finish after another path without asking EA", async () => {
    const fetcher = vi.fn(stubFetch);
    const app = buildApp(fetcher);
    const actor = "actor-completed-organizer";
    const organization = await app.request("/v1/identity/onboarding/organization", {
      method: "POST",
      headers: serviceHeaders(actor),
      body: JSON.stringify({
        name: "Liga ya creada",
        timeZone: "America/Lima",
        gameAccount: null,
      }),
    });
    expect(organization.status).toBe(200);
    fetcher.mockClear();

    const player = await app.request("/v1/identity/onboarding/player", {
      method: "POST",
      headers: serviceHeaders(actor),
      body: JSON.stringify({
        gameAccount: null,
        externalClub: {
          providerKey: "ea-clubs",
          externalClubId: "999999",
          platform: "common-gen5",
          gameEdition: "fc26",
        },
      }),
    });

    expect(player.status).toBe(409);
    expect(await player.json()).toMatchObject({
      code: "identity.onboarding_path_conflict",
      details: { completedPath: "organization", requestedPath: "player" },
    });
    expect(fetcher).not.toHaveBeenCalled();
  });
});

it("finishes the main organization path without a competition or game account and allows creating a competition later", async () => {
  const app = buildApp(stubFetch);
  const actor = "actor-organization-main";
  const response = await app.request("/v1/identity/onboarding/organization", {
    method: "POST",
    headers: serviceHeaders(actor),
    body: JSON.stringify({ name: "Liga principal", timeZone: "America/Lima" }),
  });
  expect(response.status).toBe(200);
  const organization = await parseResponse(completeOrganizationOnboardingResponseSchema, response);
  expect(organization.destination).toEqual({
    kind: "organization",
    organizationId: organization.organizationId,
  });
  const read = (path: string) => app.request(`/v1${path}`, { headers: serviceHeaders(actor) });
  expect(await (await read("/identity/onboarding")).json()).toMatchObject({
    completed: true,
    path: "organization",
  });
  expect(await (await read("/players/me")).json()).toMatchObject({ gameAccounts: [] });
  const competitionPath = `/organizations/${organization.organizationId}/competitions`;
  expect(await (await read(competitionPath)).json()).toEqual({
    competitions: [],
    organizationTeamsCount: 0,
  });
  const created = await app.request(`/v1${competitionPath}`, {
    method: "POST",
    headers: serviceHeaders(actor),
    body: JSON.stringify(onboardingCompetition),
  });
  expect(created.status).toBe(201);
  expect(await (await read(competitionPath)).json()).toMatchObject({
    competitions: [{ name: "Copa Inicial", status: "draft" }],
  });
});

it("does not complete onboarding or create an organization when its time zone is invalid", async () => {
  const app = buildApp(stubFetch);
  const actor = "actor-invalid-org-zone";
  const response = await app.request("/v1/identity/onboarding/organization", {
    method: "POST",
    headers: serviceHeaders(actor),
    body: JSON.stringify({ name: "Liga inválida", timeZone: "Invalid/Zone" }),
  });
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ code: "organizations.invalid_time_zone" });
  expect(
    await (await app.request("/v1/identity/onboarding", { headers: serviceHeaders(actor) })).json(),
  ).toMatchObject({ completed: false });
  expect(
    await (await app.request("/v1/organizations/mine", { headers: serviceHeaders(actor) })).json(),
  ).toEqual({ memberships: [] });
});

it("GET /v1/me/bootstrap aggregates shell bootstrap data and optional initialScope access (#406)", async () => {
  const app = buildApp(stubFetch);
  const actor = "actor-bootstrap-org";
  const created = await app.request("/v1/identity/onboarding/organization", {
    method: "POST",
    headers: serviceHeaders(actor),
    body: JSON.stringify({ name: "Liga Bootstrap", timeZone: "America/Lima" }),
  });
  expect(created.status).toBe(200);
  const org = await parseResponse(completeOrganizationOnboardingResponseSchema, created);

  const compRes = await app.request(`/v1/organizations/${org.organizationId}/competitions`, {
    method: "POST",
    headers: serviceHeaders(actor),
    body: JSON.stringify(onboardingCompetition),
  });
  expect(compRes.status).toBe(201);

  const bootRes = await app.request(
    `/v1/me/bootstrap?organizationId=${org.organizationId}&permissions=organizations.update,competitions.sanctions.manage`,
    { headers: serviceHeaders(actor) },
  );
  expect(bootRes.status).toBe(200);
  const boot = await parseResponse(getMeBootstrapResponseSchema, bootRes);
  expect(boot.onboarding.completed).toBe(true);
  expect(boot.deletion.deletion.status).toBe("active");
  expect(boot.postAuthDestination).toEqual({
    kind: "organization",
    organizationId: org.organizationId,
  });
  expect(boot.memberships).toHaveLength(1);
  expect(boot.organizationCompetitions).toHaveLength(1);
  expect(boot.organizationCompetitions[0]?.competitions).toHaveLength(1);
  expect(boot.initialAccess?.permissions).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ permission: "organizations.update", allowed: true }),
      expect.objectContaining({ permission: "competitions.sanctions.manage", allowed: true }),
    ]),
  );

  // Unauthenticated caller receives 401.
  expect((await app.request("/v1/me/bootstrap")).status).toBe(401);
});

it("GET /v1/me/bootstrap returns a missing crest as stored, without asking EA", async () => {
  let eaCalls = 0;
  const app = buildApp(
    createFetch(() => {
      eaCalls += 1;
      return Response.json(clubInfoFixture);
    }),
  );
  const headers = serviceHeaders("actor-bootstrap-crestless");
  const associated = await app.request("/v1/players/me/external-club", {
    method: "POST",
    headers,
    body: JSON.stringify({
      providerKey: "ea-clubs",
      externalClubId: "10754",
      name: "Fera Enjaulada",
      platform: "common-gen5",
      gameEdition: "fc26",
      imageUrl: null,
    }),
  });
  expect(associated.status).toBe(201);
  const bootstrapCrest = async () => {
    const response = await app.request("/v1/me/bootstrap", { headers });
    expect(response.status).toBe(200);
    const { player } = await parseResponse(getMeBootstrapResponseSchema, response);
    expect(player.externalClubs).toHaveLength(1);
    return player.externalClubs[0]?.imageUrl;
  };

  eaCalls = 0;
  expect(await bootstrapCrest()).toBeNull();
  expect(eaCalls).toBe(0);

  // The profile read is what fills the crest in; bootstrap then returns the stored one.
  const profile = await app.request("/v1/players/me", { headers });
  const crest = (await parseResponse(getMyPlayerProfileResponseSchema, profile)).externalClubs[0]
    ?.imageUrl;
  expect(crest).toContain("/crests/");
  expect(eaCalls).toBe(1);
  expect(await bootstrapCrest()).toBe(crest);
  expect(eaCalls).toBe(1);
});
