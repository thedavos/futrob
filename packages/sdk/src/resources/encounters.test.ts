import { describe, expect, it } from "vite-plus/test";
import { createFutrobClient } from "../client.ts";
import { FutrobApiError } from "../errors.ts";
import { mockFetch, parseMockJsonBody, requestUrl } from "../testing/mock-fetch.ts";

const requestDto = {
  id: "req-1",
  organizationId: "org-1",
  competitionId: "competition-1",
  encounterId: "encounter-1",
  requestingTeamId: "team-home",
  initiatedByActorId: "captain-1",
  scope: { type: "entire_encounter" as const },
  status: "open" as const,
  version: 1,
  currentProposalId: "proposal-1",
  proposals: [
    {
      id: "proposal-1",
      proposedStartAt: "2099-01-15T23:00:00.000Z",
      proposedByActorId: "captain-1",
      proposedByTeamId: "team-home",
      reason: "Team travel conflict",
      createdAt: "2026-09-14T20:00:00.000Z",
      responseDeadline: "2026-09-15T08:00:00.000Z",
    },
  ],
  decisions: [],
  actions: [],
  allowedActions: [],
  respondAs: null,
  blockedActions: [],
  application: null,
  createdAt: "2026-09-14T20:00:00.000Z",
  updatedAt: "2026-09-14T20:00:00.000Z",
};

const listedCreation = {
  blockedReason: null,
  teams: [{ teamId: "team-away", blockedReason: null }],
  scopes: [
    {
      scope: { type: "entire_encounter" as const },
      currentStartAt: "2099-01-10T23:00:00.000Z",
      blockedReason: "active_request_exists" as const,
    },
  ],
};

const createBody = {
  requestingTeamId: "team-home",
  scope: { type: "entire_encounter" as const },
  proposedWallTime: { year: 2099, month: 1, day: 15, hour: 18, minute: 0, second: 0 },
  reason: "Team travel conflict",
  idempotencyKey: "idem-1",
};

describe("createFutrobClient encounters schedule-change-requests", () => {
  it("creates a request through the shared contract", async () => {
    const client = createFutrobClient({
      baseUrl: "https://api.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        expect(requestUrl(input)).toBe(
          "https://api.example.com/api/v1/encounters/encounter-1/schedule-change-requests",
        );
        expect(init?.method).toBe("POST");
        expect(parseMockJsonBody(init)).toEqual(createBody);
        return Response.json(requestDto);
      }),
    });

    await expect(
      client.encounters.createScheduleChangeRequest("encounter-1", createBody),
    ).resolves.toEqual(requestDto);
  });

  it("lists closed history and rejects an idempotency key leaking into the response", async () => {
    const client = createFutrobClient({
      baseUrl: "https://api.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        expect(requestUrl(input)).toBe(
          "https://api.example.com/api/v1/encounters/encounter-1/schedule-change-requests",
        );
        expect(init?.method).toBe("GET");
        return Response.json({
          requests: [{ ...requestDto, status: "rejected", idempotencyKey: "secret" }],
          creation: listedCreation,
        });
      }),
    });

    const listed = await client.encounters.listScheduleChangeRequests("encounter-1");
    expect(listed).toEqual({
      requests: [{ ...requestDto, status: "rejected" }],
      creation: listedCreation,
    });
    expect(listed.requests[0]).not.toHaveProperty("idempotencyKey");
  });

  it("reads one request by id with its history", async () => {
    const client = createFutrobClient({
      baseUrl: "https://api.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        expect(requestUrl(input)).toBe(
          "https://api.example.com/api/v1/encounters/encounter-1/schedule-change-requests/req%2F1",
        );
        expect(init?.method).toBe("GET");
        return Response.json({ ...requestDto, id: "req/1" });
      }),
    });

    await expect(
      client.encounters.getScheduleChangeRequest("encounter-1", "req/1"),
    ).resolves.toMatchObject({ id: "req/1", version: 1, currentProposalId: "proposal-1" });
  });

  it("counters and accepts the current proposal with the caller's key and version", async () => {
    const sent: { url: string; body: unknown }[] = [];
    const accepted = {
      request: {
        ...requestDto,
        status: "accepted" as const,
        version: 3,
        currentProposalId: "proposal-2",
        actions: [],
        allowedActions: [],
        application: {
          id: "application-1",
          proposalId: "proposal-2",
          requestVersion: 3,
          appliedByActorId: "captain-1",
          previousEncounterStartAt: "2099-01-10T23:00:00.000Z",
          appliedEncounterStartAt: "2099-01-16T23:00:00.000Z",
          slots: [
            {
              officialSlot: 1,
              previousStartAt: "2099-01-10T23:00:00.000Z",
              appliedStartAt: "2099-01-16T23:00:00.000Z",
            },
          ],
          appliedAt: "2026-09-15T20:00:00.000Z",
        },
      },
      replayed: false,
    };
    const client = createFutrobClient({
      baseUrl: "https://api.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        expect(init?.method).toBe("POST");
        sent.push({ url: requestUrl(input), body: parseMockJsonBody(init) });
        return Response.json(accepted);
      }),
    });
    const target = { encounterId: "encounter-1", requestId: "req-1", proposalId: "proposal-2" };

    const result = await client.encounters.acceptScheduleChangeProposal(target, {
      expectedVersion: 2,
      commandKey: " accept-1 ",
      responder: { authority: "rival_team", teamId: "team-home" },
    });
    await client.encounters.counterScheduleChangeProposal(target, {
      expectedVersion: 2,
      commandKey: "counter-1",
      teamId: "team-away",
      proposedWallTime: { year: 2099, month: 1, day: 16, hour: 18, minute: 0, second: 0 },
      reason: "Rival travel conflict",
      timeZone: "America/Lima",
    });

    expect(result).toEqual(accepted);
    expect(sent).toEqual([
      {
        url: "https://api.example.com/api/v1/encounters/encounter-1/schedule-change-requests/req-1/proposals/proposal-2/accept",
        body: {
          expectedVersion: 2,
          commandKey: "accept-1",
          responder: { authority: "rival_team", teamId: "team-home" },
        },
      },
      {
        url: "https://api.example.com/api/v1/encounters/encounter-1/schedule-change-requests/req-1/proposals/proposal-2/counter",
        body: {
          expectedVersion: 2,
          commandKey: "counter-1",
          teamId: "team-away",
          proposedWallTime: { year: 2099, month: 1, day: 16, hour: 18, minute: 0, second: 0 },
          reason: "Rival travel conflict",
          timeZone: "America/Lima",
        },
      },
    ]);
  });

  it("surfaces a version conflict once, without retrying under another key", async () => {
    const attempts: unknown[] = [];
    const client = createFutrobClient({
      baseUrl: "https://api.example.com/api/v1",
      maxRetries: 3,
      fetchImpl: mockFetch(async (_input, init) => {
        attempts.push(parseMockJsonBody(init));
        return Response.json(
          {
            code: "scheduling.schedule_change_version_conflict",
            messageKey: "errors.scheduling.schedule_change_version_conflict",
          },
          { status: 409 },
        );
      }),
    });

    const rejection = client.encounters.rejectScheduleChangeProposal(
      { encounterId: "encounter-1", requestId: "req-1", proposalId: "proposal-1" },
      {
        expectedVersion: 1,
        commandKey: "reject-1",
        responder: { authority: "organizer" },
        reason: "Venue unavailable",
      },
    );

    await expect(rejection).rejects.toBeInstanceOf(FutrobApiError);
    await expect(rejection).rejects.toMatchObject({
      status: 409,
      code: "scheduling.schedule_change_version_conflict",
    });
    expect(attempts).toEqual([
      {
        expectedVersion: 1,
        commandKey: "reject-1",
        responder: { authority: "organizer" },
        reason: "Venue unavailable",
      },
    ]);
  });
});

describe("createFutrobClient encounters view", () => {
  it("reads one Encounter with both Teams and each slot's start from an API that predates score", async () => {
    const view = {
      encounterId: "encounter-1",
      competition: {
        id: "competition-1",
        organizationId: "org-1",
        name: "Liga Futrob",
        timeZone: "America/Lima",
      },
      round: { number: 4, total: 9 },
      scheduledStartAt: "2026-09-14T20:00:00.000Z",
      officialMatchCount: 2,
      home: { teamId: "team-home", name: "Cuervos FC", externalClub: null },
      away: { teamId: "team-away", name: "Maderas FC", externalClub: null },
      resolutionMode: "aggregate_score",
      officialMatches: [
        { officialSlot: 1, scheduledStartAt: "2026-09-14T20:00:00.000Z" },
        { officialSlot: 2, scheduledStartAt: "2026-09-16T22:30:00.000Z" },
      ],
    };
    const client = createFutrobClient({
      baseUrl: "https://api.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        expect(requestUrl(input)).toBe(
          "https://api.example.com/api/v1/organizations/org-1/encounters/encounter-1",
        );
        expect(init?.method).toBe("GET");
        return Response.json(view);
      }),
    });

    await expect(client.encounters.getView("org-1", "encounter-1")).resolves.toEqual({
      ...view,
      score: null,
      administrativeDecision: null,
      officialSlotSources: [],
    });
  });

  it("reads a competition's Encounters from an API that predates round identity, series mode and score", async () => {
    const legacyEncounter = {
      encounterId: "encounter-1",
      round: { number: 1, total: 3 },
      scheduledStartAt: "2026-09-14T20:00:00.000Z",
      officialMatchCount: 1,
      home: { teamId: "team-home", name: "Cuervos FC" },
      away: { teamId: "team-away", name: "Maderas FC" },
      status: "official",
    };
    const client = createFutrobClient({
      baseUrl: "https://api.example.com/api/v1",
      fetchImpl: mockFetch(async (input) => {
        expect(requestUrl(input)).toBe(
          "https://api.example.com/api/v1/organizations/org-1/competitions/competition-1/encounters",
        );
        return Response.json({
          competition: { id: "competition-1", name: "Liga Futrob", timeZone: "America/Lima" },
          encounters: [legacyEncounter],
        });
      }),
    });

    const list = await client.encounters.listByCompetition("org-1", "competition-1");

    expect(list.encounters).toEqual([
      {
        ...legacyEncounter,
        round: { id: null, number: 1, total: 3, stage: null },
        resolutionMode: null,
        score: null,
        administrativeKind: null,
      },
    ]);
  });

  it("reads the competition's current fixture, and previews a generation, with Team names", async () => {
    const current = {
      fixture: {
        id: "fixture-1",
        revision: 1,
        status: "active",
        generationKey: "competition-1:1",
        organizationId: "org-1",
        competitionId: "competition-1",
        rulesVersion: 1,
        generationVersion: 1,
        format: "league",
        timeZone: "America/Lima",
        homeAndAway: false,
        seed: ["team-home", "team-away"],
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
                scheduledStartAt: "2026-09-14T20:00:00.000Z",
                encounters: [
                  {
                    id: "encounter-1",
                    stageId: "stage-1",
                    roundId: "round-1",
                    order: 1,
                    home: { kind: "team", teamId: "team-home" },
                    away: { kind: "team", teamId: "team-away" },
                    scheduledStartAt: "2026-09-14T20:00:00.000Z",
                    officialMatchCount: 1,
                    series: null,
                  },
                ],
              },
            ],
          },
        ],
      },
      teams: [
        { teamId: "team-home", name: "Cuervos FC" },
        { teamId: "team-away", name: "Maderas FC" },
      ],
    };
    const client = createFutrobClient({
      baseUrl: "https://api.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        const fixturePath =
          "https://api.example.com/api/v1/organizations/org%201/competitions/competition-1/fixture";
        if (requestUrl(input) === `${fixturePath}/preview`) {
          expect(init?.method).toBe("POST");
          expect(JSON.parse(String(init?.body))).toMatchObject({ generationVersion: 1 });
          return Response.json(current);
        }
        expect(requestUrl(input)).toBe(fixturePath);
        expect(init?.method).toBe("GET");
        return Response.json(current);
      }),
    });

    await expect(client.encounters.getCurrentFixture("org 1", "competition-1")).resolves.toEqual(
      current,
    );
    await expect(
      client.encounters.previewFixture("org 1", "competition-1", {
        generationVersion: 1,
        startsAt: "2026-09-14T20:00:00.000Z",
        roundIntervalDays: 7,
        homeAndAway: false,
      }),
    ).resolves.toEqual(current);
  });
});
it.each(["current", "proposed"] as const)(
  "preserves the %s notice anchor for schedule-change consumers",
  async (anchor) => {
    const client = createFutrobClient({
      baseUrl: "https://api.example.com/api/v1",
      fetchImpl: mockFetch(() =>
        Response.json(
          {
            code: "scheduling.reschedule_notice_not_met",
            messageKey: "errors.scheduling.reschedule_notice_not_met",
            details: { anchor },
          },
          { status: 409 },
        ),
      ),
    });

    await expect(
      client.encounters.createScheduleChangeRequest("encounter-1", createBody),
    ).rejects.toMatchObject({
      status: 409,
      code: "scheduling.reschedule_notice_not_met",
      messageKey: "errors.scheduling.reschedule_notice_not_met",
      details: { anchor },
    });
  },
);

describe("organizer resolution SDK", () => {
  it("sends each resolution to the encoded request and returns resolved history and replay", async () => {
    const sent: { url: string; method: string | undefined; body: unknown }[] = [];
    const client = createFutrobClient({
      baseUrl: "https://api.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        sent.push({ url: requestUrl(input), method: init?.method, body: parseMockJsonBody(init) });
        return Response.json({
          request: { ...requestDto, status: "resolved_by_organizer", version: 3 },
          replayed: true,
        });
      }),
    });
    const resolutions = [
      {
        outcome: "schedule_set" as const,
        reason: "New date",
        proposedStartAt: "2026-10-20T15:00:00.000Z",
      },
      { outcome: "schedule_kept" as const, reason: "Keep date" },
      {
        outcome: "walkover_intended" as const,
        reason: "Opponent absent",
        winningTeamId: "team-home",
      },
    ];
    for (const resolution of resolutions) {
      const response = await client.encounters.resolveScheduleChangeRequest("enc/1", "req/1", {
        proposalId: "proposal-1",
        expectedVersion: 2,
        commandKey: " resolve-1 ",
        resolution,
      });
      expect({
        status: response.request.status,
        version: response.request.version,
        replayed: response.replayed,
      }).toEqual({
        status: "resolved_by_organizer",
        version: 3,
        replayed: true,
      });
    }
    expect(sent).toEqual(
      resolutions.map((resolution) => ({
        url: "https://api.example.com/api/v1/encounters/enc%2F1/schedule-change-requests/req%2F1/resolve",
        method: "POST",
        body: { proposalId: "proposal-1", expectedVersion: 2, commandKey: "resolve-1", resolution },
      })),
    );
  });
});

describe("encounter EA sync", () => {
  it("requests a sync of the Encounter and reads its state on the same path", async () => {
    const calls: string[] = [];
    const client = createFutrobClient({
      baseUrl: "https://api.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        calls.push(`${init?.method} ${requestUrl(input)}`);
        return init?.method === "POST"
          ? Response.json(
              {
                sync: {
                  state: "syncing",
                  lastCompletedAt: null,
                  nextRetryAt: null,
                  lastErrorCode: null,
                },
                jobs: [{ id: "job-1", requestId: "request-1" }],
                quotaExhausted: null,
              },
              { status: 202 },
            )
          : Response.json({
              state: "failed",
              lastCompletedAt: "2026-09-14T21:01:00.000Z",
              lastErrorCode: "game_data.provider_unavailable",
              cooldownUntil: "2026-09-14T21:06:00.000Z",
            });
      }),
    });

    await expect(client.encounters.requestProviderSync("encounter/1")).resolves.toEqual({
      sync: { state: "syncing", lastCompletedAt: null, nextRetryAt: null, lastErrorCode: null },
      jobs: [{ id: "job-1", requestId: "request-1" }],
      quotaExhausted: null,
    });
    await expect(client.encounters.getProviderSync("encounter/1")).resolves.toMatchObject({
      state: "failed",
      cooldownUntil: "2026-09-14T21:06:00.000Z",
    });
    expect(calls).toEqual([
      "POST https://api.example.com/api/v1/encounters/encounter%2F1/provider-sync",
      "GET https://api.example.com/api/v1/encounters/encounter%2F1/provider-sync",
    ]);
  });

  it("captures and lists typed-in candidates of a manual competition", async () => {
    const candidate = {
      reference: { providerKey: "manual", externalId: "capture-1" },
      officialSlot: 1,
      home: { teamId: "home", name: "Home", goals: 2 },
      away: { teamId: "away", name: "Away", goals: 1 },
      players: [],
      occurredAt: "2026-09-14T20:00:00.000Z",
      capturedByActorId: "captain",
      capturedByTeamId: "home",
      capturedAt: "2026-09-14T22:00:00.000Z",
    };
    const calls: string[] = [];
    const client = createFutrobClient({
      baseUrl: "https://api.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        calls.push(`${init?.method} ${String(input)}`);
        return Response.json(
          init?.method === "POST"
            ? { candidates: [candidate] }
            : {
                encounterId: "enc/1",
                playerStatsEnabled: false,
                slots: [{ officialSlot: 1, scheduledStartAt: "2026-09-14T20:00:00.000Z" }],
                home: { teamId: "home", name: "Home", roster: [] },
                away: { teamId: "away", name: "Away", roster: [] },
                candidates: [candidate],
              },
        );
      }),
    });

    const captured = await client.encounters.captureManualCandidates("org", "enc/1", {
      actingTeamId: "home",
      slots: [{ officialSlot: 1, homeGoals: 2, awayGoals: 1 }],
    });
    const listed = await client.encounters.listManualCandidates("org", "enc/1");

    expect(captured.candidates).toEqual(listed.candidates);
    const url =
      "https://api.example.com/api/v1/organizations/org/encounters/enc%2F1/manual-candidates";
    expect(calls).toEqual([`POST ${url}`, `GET ${url}`]);
    await expect(
      client.encounters.captureManualCandidates("org", "enc/1", {
        slots: [{ officialSlot: 1, homeGoals: -1, awayGoals: 0 }],
      }),
    ).rejects.toThrow();
    expect(calls).toHaveLength(2);
  });

  it("surfaces the exhausted quota as a 402 with its plan limit", async () => {
    const client = createFutrobClient({
      baseUrl: "https://api.example.com/api/v1",
      fetchImpl: mockFetch(async () =>
        Response.json(
          {
            code: "game_data.sync_quota_exhausted",
            messageKey: "errors.game_data.sync_quota_exhausted",
            details: { planLimit: "provider_sync_jobs", max: 60, used: 60 },
          },
          { status: 402 },
        ),
      ),
    });

    const failure = await client.encounters.requestProviderSync("encounter-1").catch((e) => e);
    expect(failure).toBeInstanceOf(FutrobApiError);
    expect(failure).toMatchObject({ status: 402, code: "game_data.sync_quota_exhausted" });
  });
});
