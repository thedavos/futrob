import { describe, expect, it } from "vite-plus/test";
import { createFutrobClient } from "../client.ts";
import { mockFetch, parseMockJsonBody, requestUrl } from "../testing/mock-fetch.ts";

describe("context discovery SDK resources", () => {
  it("lists actor-accessible competitions", async () => {
    let requestedUrl = "";
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input) => {
        requestedUrl = requestUrl(input);
        return Response.json({
          competitions: [
            {
              competition: {
                id: "competition-1",
                organizationId: "org-1",
                name: "Liga",
                status: "published",
                modality: "fc-clubs",
                exploreListing: "listed",
                resultSource: "ea-clubs",
                manualPlayerStatsEnabled: false,
                gameEdition: "FC 26",
                platform: "pc",
                region: "south-america",
                timeZone: "America/Lima",
                format: "league",
                teams: { min: 2, max: null },
                schedule: { startsOn: null, endsOn: null },
                cover: { kind: "preset", preset: "cup" },
                createdAt: "2026-08-07T12:00:00.000Z",
                updatedAt: "2026-08-07T12:00:00.000Z",
              },
              role: "vice_captain",
            },
          ],
        });
      }),
    });

    const result = await client.competitions.listMine();

    expect(result.competitions[0]?.role).toBe("vice_captain");
    expect(requestedUrl).toBe("https://app.example.com/api/v1/competitions/mine");
  });

  it("reads competitions of an API that predates the result source", async () => {
    const competition = {
      id: "competition-1",
      organizationId: "org-1",
      name: "Liga",
      status: "published",
      modality: "fc-clubs",
      exploreListing: "listed",
      gameEdition: "FC 26",
      platform: "pc",
      region: "south-america",
      timeZone: "America/Lima",
      format: "league",
      teams: { min: 2, max: null },
      schedule: { startsOn: null, endsOn: null },
      cover: { kind: "preset", preset: "cup" },
      createdAt: "2026-08-07T12:00:00.000Z",
      updatedAt: "2026-08-07T12:00:00.000Z",
    };
    const respondWith = (body: unknown) =>
      createFutrobClient({
        baseUrl: "https://app.example.com/api/v1",
        fetchImpl: mockFetch(async () => Response.json(body)),
      });

    const mine = await respondWith({
      competitions: [{ competition, role: "vice_captain" }],
    }).competitions.listMine();
    const bootstrap = await respondWith({
      deletion: { deletion: { status: "active" }, blockers: [] },
      onboarding: {
        completed: true,
        completedAt: "2026-09-01T00:00:00.000Z",
        version: 1,
        path: "player",
        currentStep: null,
      },
      preferences: { sidebarLayout: "navigation" },
      postAuthDestination: { kind: "personal" },
      memberships: [],
      accessibleCompetitions: [{ competition, role: "vice_captain" }],
      organizationCompetitions: [{ organizationId: "org-1", competitions: [competition] }],
      player: { profile: null, gameAccounts: [], externalClubs: [] },
      teams: { teams: [], activeRosterMembershipId: null },
    }).identity.getBootstrap();

    const read = { resultSource: "ea-clubs", manualPlayerStatsEnabled: false };
    expect(mine.competitions[0]?.competition).toMatchObject(read);
    expect(bootstrap.accessibleCompetitions[0]?.competition).toMatchObject(read);
    expect(bootstrap.organizationCompetitions[0]?.competitions[0]).toMatchObject(read);
  });

  it("explores published competitions with typed filters", async () => {
    let requestedUrl = "";
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input) => {
        requestedUrl = requestUrl(input);
        return Response.json({
          items: [
            {
              competition: {
                id: "competition-1",
                organizationId: "org-1",
                name: "Liga Norte",
                status: "published",
                modality: "fc-clubs",
                exploreListing: "listed",
                resultSource: "ea-clubs",
                manualPlayerStatsEnabled: false,
                gameEdition: "FC 26",
                platform: "pc",
                region: "south-america",
                timeZone: "America/Lima",
                format: "league",
                teams: { min: 2, max: null },
                schedule: { startsOn: null, endsOn: null },
                cover: { kind: "preset", preset: "cup" },
                createdAt: "2026-08-07T12:00:00.000Z",
                updatedAt: "2026-08-07T12:00:00.000Z",
              },
              organization: { id: "org-1", name: "Liga Andina" },
              approvedTeamCount: 4,
            },
          ],
          total: 1,
          nextCursor: null,
        });
      }),
    });

    const result = await client.competitions.explore({
      q: "Norte",
      format: "league",
      status: "published",
    });

    expect(result.items[0]?.organization.name).toBe("Liga Andina");
    expect(result.items[0]?.approvedTeamCount).toBe(4);
    expect(requestedUrl).toBe(
      "https://app.example.com/api/v1/competitions/explore?q=Norte&format=league&status=published&sort=updated-desc&limit=24",
    );
  });

  it.each([
    { id: "org-1", name: "Liga Andina" },
    {
      id: "org-1",
      name: "Liga Andina",
      slug: "liga-andina",
      logo: { kind: "upload", key: "organization-logos/org-1/logo.webp" },
    },
  ])("loads one discoverable competition", async (organization) => {
    let requestedUrl = "";
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input) => {
        requestedUrl = requestUrl(input);
        return Response.json({
          competition: {
            id: "competition-1",
            organizationId: "org-1",
            name: "Liga Norte",
            status: "published",
            modality: "fc-clubs",
            exploreListing: "listed",
            resultSource: "ea-clubs",
            manualPlayerStatsEnabled: false,
            gameEdition: "FC 26",
            platform: "pc",
            region: "south-america",
            timeZone: "America/Lima",
            format: "league",
            teams: { min: 2, max: null },
            schedule: { startsOn: null, endsOn: null },
            cover: { kind: "preset", preset: "cup" },
            createdAt: "2026-08-07T12:00:00.000Z",
            updatedAt: "2026-08-07T12:00:00.000Z",
          },
          organization,
          approvedTeamCount: 4,
        });
      }),
    });

    const result = await client.competitions.getExplore("competition-1");

    expect(result.organization).toEqual(organization);
    expect(result.competition.name).toBe("Liga Norte");
    expect(requestedUrl).toBe("https://app.example.com/api/v1/competitions/explore/competition-1");
  });

  it("lists open competitions through the actor-free internal route", async () => {
    let requestedUrl = "";
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input) => {
        requestedUrl = requestUrl(input);
        return Response.json({ items: [] });
      }),
    });

    const result = await client.competitions.listOpenAnonymously({
      q: " Liga ",
      platform: "pc",
      limit: 3,
    });

    expect(result.items).toEqual([]);
    expect(requestedUrl).toBe(
      "https://app.example.com/api/v1/internal/competitions/explore/open?q=Liga&platform=pc&limit=3",
    );
  });

  it("creates a competition with manual results and player stats", async () => {
    let body: unknown;
    const input = {
      name: "Liga Barrio",
      gameEdition: "FC 26",
      platform: "pc",
      region: "south-america",
      timeZone: "America/Lima",
      format: "league",
      resultSource: "manual",
      manualPlayerStatsEnabled: true,
    } as const;
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (_input, init) => {
        body = parseMockJsonBody(init);
        return Response.json({
          competition: {
            ...input,
            id: "competition-1",
            organizationId: "org-1",
            status: "draft",
            modality: "fc-clubs",
            exploreListing: "listed",
            teams: { min: 2, max: null },
            schedule: { startsOn: null, endsOn: null },
            cover: { kind: "preset", preset: "cup" },
            createdAt: "2026-08-07T12:00:00.000Z",
            updatedAt: "2026-08-07T12:00:00.000Z",
          },
          rules: {
            version: 1,
            regularStage: null,
            knockoutStage: null,
            awayGoalsEnabled: false,
            maxRosterSize: null,
            rankingEligibility: null,
            createdAt: "2026-08-07T12:00:00.000Z",
          },
        });
      }),
    });

    const { competition } = await client.competitions.createDraft("org-1", input);

    expect(body).toEqual(input);
    expect(competition.resultSource).toBe("manual");
    expect(competition.manualPlayerStatsEnabled).toBe(true);
  });

  it("lists or unlists a competition in Explore", async () => {
    let call: { url: string; method: string; body: unknown } | null = null;
    const competition = {
      id: "competition-1",
      organizationId: "org-1",
      name: "Liga Norte",
      status: "registration",
      modality: "fc-clubs",
      exploreListing: "unlisted",
      resultSource: "ea-clubs",
      manualPlayerStatsEnabled: false,
      gameEdition: "FC 26",
      platform: "pc",
      region: "south-america",
      timeZone: "America/Lima",
      format: "league",
      teams: { min: 2, max: null },
      schedule: { startsOn: null, endsOn: null },
      cover: { kind: "preset", preset: "cup" },
      createdAt: "2026-08-07T12:00:00.000Z",
      updatedAt: "2026-08-07T12:00:00.000Z",
    };
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        call = {
          url: requestUrl(input),
          method: init?.method ?? "GET",
          body: parseMockJsonBody(init),
        };
        return Response.json({
          competition,
          rules: {
            version: 1,
            regularStage: null,
            knockoutStage: null,
            awayGoalsEnabled: false,
            maxRosterSize: null,
            rankingEligibility: null,
            createdAt: "2026-08-07T12:00:00.000Z",
          },
        });
      }),
    });

    const result = await client.competitions.updateExploreListing("org-1", "competition-1", {
      exploreListing: "unlisted",
    });

    expect(result.competition.exploreListing).toBe("unlisted");
    expect(call).toEqual({
      url: "https://app.example.com/api/v1/organizations/org-1/competitions/competition-1/explore-listing",
      method: "PUT",
      body: { exploreListing: "unlisted" },
    });
  });

  it("runs the lifecycle commands against their endpoints", async () => {
    const calls: { url: string; method: string; body: unknown }[] = [];
    const draft = (status: string) => ({
      competition: {
        id: "competition-1",
        organizationId: "org-1",
        name: "Liga Norte",
        status,
        modality: "fc-clubs",
        exploreListing: "listed",
        resultSource: "ea-clubs",
        manualPlayerStatsEnabled: false,
        gameEdition: "FC 26",
        platform: "pc",
        region: "south-america",
        timeZone: "America/Lima",
        format: "league",
        teams: { min: 2, max: null },
        schedule: { startsOn: null, endsOn: null },
        cover: { kind: "preset", preset: "cup" },
        createdAt: "2026-08-07T12:00:00.000Z",
        updatedAt: "2026-08-07T12:00:00.000Z",
      },
      rules: {
        version: 1,
        regularStage: null,
        knockoutStage: null,
        awayGoalsEnabled: false,
        maxRosterSize: null,
        rankingEligibility: null,
        createdAt: "2026-08-07T12:00:00.000Z",
      },
    });
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        const url = requestUrl(input);
        calls.push({
          url,
          method: init?.method ?? "GET",
          body: init?.body ? parseMockJsonBody(init) : null,
        });
        if (init?.method === "DELETE") return new Response(null, { status: 204 });
        return Response.json(draft(url.endsWith("/finish") ? "finished" : "paused"));
      }),
    });

    const paused = await client.competitions.pause("org-1", "competition-1");
    const finished = await client.competitions.finish("org-1", "competition-1", {
      confirmUnofficialEncounters: true,
      reason: "Fin",
    });
    await client.competitions.deleteDraft("org-1", "competition-2");

    expect(paused.competition.status).toBe("paused");
    expect(finished.competition.status).toBe("finished");
    expect(calls).toEqual([
      {
        url: "https://app.example.com/api/v1/organizations/org-1/competitions/competition-1/pause",
        method: "POST",
        body: null,
      },
      {
        url: "https://app.example.com/api/v1/organizations/org-1/competitions/competition-1/finish",
        method: "POST",
        body: { confirmUnofficialEncounters: true, reason: "Fin" },
      },
      {
        url: "https://app.example.com/api/v1/organizations/org-1/competitions/competition-2",
        method: "DELETE",
        body: null,
      },
    ]);
  });

  it("applies to a competition and reads the actor's application", async () => {
    const calls: { url: string; method: string; body: unknown }[] = [];
    const application = {
      entryId: "entry-1",
      status: "pending",
      teamId: "team-1",
      teamName: "Los Postulantes",
      createdAt: "2026-09-27T12:00:00.000Z",
    };
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        calls.push({
          url: requestUrl(input),
          method: init?.method ?? "GET",
          body: init?.body ? parseMockJsonBody(init) : null,
        });
        return init?.method === "POST"
          ? Response.json(application, { status: 201 })
          : Response.json({ application });
      }),
    });

    const applied = await client.competitions.apply("competition-1", {
      teamName: "Los Postulantes",
      creationKey: "apply-key-0001",
    });
    const mine = await client.competitions.getMyApplication("competition-1");

    expect(applied.status).toBe("pending");
    expect(mine.application?.teamName).toBe("Los Postulantes");
    expect(calls).toEqual([
      {
        url: "https://app.example.com/api/v1/competitions/explore/competition-1/application",
        method: "POST",
        body: { teamName: "Los Postulantes", creationKey: "apply-key-0001" },
      },
      {
        url: "https://app.example.com/api/v1/competitions/explore/competition-1/application",
        method: "GET",
        body: null,
      },
    ]);
  });

  it("loads the persisted encounter scheduling snapshot", async () => {
    let requestedUrl = "";
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input) => {
        requestedUrl = requestUrl(input);
        return Response.json({
          encounterId: "encounter-1",
          organizationId: "org-1",
          competitionId: "competition-1",
          stageId: "stage-1",
          homeTeamId: "team-a",
          awayTeamId: "team-b",
          scheduledStartAt: "2026-08-07T12:00:00.000Z",
          officialMatchCount: 2,
          homeExternalClubId: null,
          awayExternalClubId: null,
          providerKey: null,
          officialMatches: [
            { officialSlot: 1, scheduledStartAt: "2026-08-07T12:00:00.000Z" },
            { officialSlot: 2, scheduledStartAt: "2026-08-08T12:00:00.000Z" },
          ],
        });
      }),
    });

    const result = await client.encounters.getScheduleSnapshot("encounter-1");

    expect(result.officialMatchCount).toBe(2);
    expect(result.officialMatches).toEqual([
      { officialSlot: 1, scheduledStartAt: "2026-08-07T12:00:00.000Z" },
      { officialSlot: 2, scheduledStartAt: "2026-08-08T12:00:00.000Z" },
    ]);
    expect(requestedUrl).toBe(
      "https://app.example.com/api/v1/encounters/encounter-1/schedule-snapshot",
    );
  });

  it("publishes an encounter scheduling snapshot", async () => {
    let method: string | undefined;
    let body: unknown;
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (_input, init) => {
        method = init?.method;
        body = parseMockJsonBody(init);
        return Response.json({
          encounterId: "encounter-1",
          organizationId: "org-1",
          competitionId: "competition-1",
          stageId: "stage-1",
          homeTeamId: "team-a",
          awayTeamId: "team-b",
          scheduledStartAt: "2026-08-07T12:00:00.000Z",
          officialMatchCount: 2,
          homeExternalClubId: null,
          awayExternalClubId: null,
          providerKey: null,
          officialMatches: [
            { officialSlot: 1, scheduledStartAt: "2026-08-07T12:00:00.000Z" },
            { officialSlot: 2, scheduledStartAt: "2026-08-07T12:00:00.000Z" },
          ],
        });
      }),
    });

    await client.encounters.upsertScheduleSnapshot("encounter-1", {
      organizationId: "org-1",
      competitionId: "competition-1",
      stageId: "stage-1",
      homeTeamId: "team-a",
      awayTeamId: "team-b",
      scheduledStartAt: "2026-08-07T12:00:00.000Z",
      officialMatchCount: 2,
    });

    expect(method).toBe("PUT");
    expect(body).toMatchObject({ competitionId: "competition-1", homeTeamId: "team-a" });
  });

  it("generates a competition fixture through the typed resource", async () => {
    let requestedUrl = "";
    let method: string | undefined;
    let body: unknown;
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        requestedUrl = requestUrl(input);
        method = init?.method;
        body = parseMockJsonBody(init);
        return Response.json(fixturePlan());
      }),
    });

    const result = await client.encounters.generateFixture("org-1", "competition-1", {
      generationVersion: 1,
      startsAt: "2026-09-01T01:00:00.000Z",
      roundIntervalDays: 7,
      homeAndAway: false,
    });

    expect(result.id).toBe("fixture-1");
    expect(method).toBe("POST");
    expect(body).toMatchObject({ generationVersion: 1, roundIntervalDays: 7 });
    expect(requestedUrl).toBe(
      "https://app.example.com/api/v1/organizations/org-1/competitions/competition-1/fixture",
    );
  });

  it("sends a stable request ID when editing a fixture encounter", async () => {
    let method: string | undefined;
    let body: unknown;
    let requestId: string | null = null;
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (_input, init) => {
        method = init?.method;
        requestId = new Headers(init?.headers).get("X-Request-ID");
        body = parseMockJsonBody(init);
        return Response.json(fixturePlan());
      }),
    });

    const stableId = "1f8c914e-a307-42aa-b2ea-ec6cfefaba83";
    await client.encounters.editFixtureEncounter(
      "org-1",
      "competition-1",
      "fixture-1",
      "encounter-1",
      {
        scheduledStartAt: "2026-09-02T01:00:00.000Z",
        reason: "Broadcast window",
        requestId: stableId,
      },
    );

    expect(method).toBe("PATCH");
    expect(requestId).toBe(stableId);
    expect(body).toMatchObject({ requestId: stableId, reason: "Broadcast window" });
  });
});

describe("Swiss commands", () => {
  function recording() {
    const calls: { url: string; method?: string; requestId: string | null; body: unknown }[] = [];
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        calls.push({
          url: String(input),
          method: init?.method,
          requestId: new Headers(init?.headers).get("X-Request-ID"),
          body: parseMockJsonBody(init),
        });
        return Response.json(fixturePlan());
      }),
    });
    return { calls, client };
  }
  const requestId = "1f8c914e-a307-42aa-b2ea-ec6cfefaba83";

  it("withdraws a Team with a stable request ID", async () => {
    const { calls, client } = recording();
    await client.encounters.withdrawSwissTeam("org-1", "competition-1", "fixture-1", {
      teamId: "team-1",
      reason: "Dropped out",
      requestId,
    });
    expect(calls).toEqual([
      {
        url: "https://app.example.com/api/v1/organizations/org-1/competitions/competition-1/fixtures/fixture-1/swiss/withdrawals",
        method: "POST",
        requestId,
        body: { teamId: "team-1", reason: "Dropped out", requestId },
      },
    ]);
  });

  it("closes a round with a stable request ID", async () => {
    const { calls, client } = recording();
    await client.encounters.closeSwissRound("org-1", "competition-1", "fixture-1", 2, {
      reason: "Deadline passed",
      requestId,
    });
    expect(calls).toEqual([
      {
        url: "https://app.example.com/api/v1/organizations/org-1/competitions/competition-1/fixtures/fixture-1/swiss/rounds/2/close",
        method: "POST",
        requestId,
        body: { reason: "Deadline passed", requestId },
      },
    ]);
  });

  it("resolves and clears a fixture tie with a stable request ID (#357)", async () => {
    const { calls, client } = recording();
    await client.encounters.resolveFixtureTie("org-1", "competition-1", "fixture-1", "final", {
      side: "away",
      teamId: "team-b",
      reason: "Penales desempate",
      requestId,
    });
    await client.encounters.resolveFixtureTie("org-1", "competition-1", "fixture-1", "final", {
      side: "away",
      teamId: null,
      reason: "Error de carga",
      requestId,
    });
    const url =
      "https://app.example.com/api/v1/organizations/org-1/competitions/competition-1/fixtures/fixture-1/encounters/final/tie-resolution";
    expect(calls).toEqual([
      {
        url,
        method: "POST",
        requestId,
        body: { side: "away", teamId: "team-b", reason: "Penales desempate", requestId },
      },
      {
        url,
        method: "POST",
        requestId,
        body: { side: "away", teamId: null, reason: "Error de carga", requestId },
      },
    ]);
  });
});

function fixturePlan() {
  return {
    id: "fixture-1",
    revision: 1,
    status: "active",
    generationKey: "competition-1:rules:1:generation:1",
    organizationId: "org-1",
    competitionId: "competition-1",
    rulesVersion: 1,
    generationVersion: 1,
    format: "league",
    timeZone: "America/Lima",
    homeAndAway: false,
    seed: ["team-a", "team-b"],
    stages: [
      {
        id: "stage-1",
        kind: "league",
        order: 1,
        rounds: [
          {
            id: "round-1",
            stageId: "stage-1",
            number: 1,
            scheduledStartAt: "2026-09-01T01:00:00.000Z",
            encounters: [
              {
                id: "encounter-1",
                stageId: "stage-1",
                roundId: "round-1",
                order: 1,
                home: { kind: "team", teamId: "team-a" },
                away: { kind: "team", teamId: "team-b" },
                scheduledStartAt: "2026-09-01T01:00:00.000Z",
                officialMatchCount: 1,
                series: {
                  id: "series-1",
                  resolutionMode: "independent_matches",
                  officialMatches: [{ id: "official-match-1", slot: 1 }],
                },
              },
            ],
          },
        ],
      },
    ],
  };
}
