import { describe, expect, it } from "vite-plus/test";
import {
  acceptScheduleChangeProposalRequestSchema,
  encounterViewReadSchema,
  encounterViewSchema,
  getMyNextEncounterResponseSchema,
  listCompetitionEncountersReadSchema,
  listCompetitionEncountersResponseSchema,
  listEncounterCandidatesReadSchema,
  listEncounterCandidatesResponseSchema,
  createScheduleChangeRequestSchema,
  listScheduleChangeRequestsResponseSchema,
  scheduleChangeRequestSchema,
  resolveScheduleChangeRequestSchema,
} from "./index.ts";

const encounter = {
  encounterId: "encounter-1",
  competition: {
    id: "competition-1",
    organizationId: "org-1",
    name: "Liga Futrob",
    timeZone: "America/Lima",
  },
  round: { number: 4, total: 10 },
  scheduledStartAt: "2026-09-07T02:00:00.000Z",
  officialMatchCount: 1 as const,
  home: {
    teamId: "team-home",
    name: "Cuervos FC1",
    externalClub: {
      providerKey: "ea-clubs" as const,
      externalClubId: "club-cuervos",
      name: "Cuervos FC1",
      platform: "common-gen5",
      gameEdition: "fc26",
      imageUrl: "https://cdn.example.com/cuervos.png",
    },
  },
  away: {
    teamId: "team-away",
    name: "MADERAS FC",
    externalClub: null,
  },
};

describe("getMyNextEncounterResponseSchema", () => {
  it("accepts a null encounter when nothing is scheduled", () => {
    expect(getMyNextEncounterResponseSchema.parse({ encounter: null })).toEqual({
      encounter: null,
    });
  });

  it("accepts a scheduled encounter with optional crests", () => {
    expect(getMyNextEncounterResponseSchema.parse({ encounter })).toEqual({ encounter });
  });

  it("accepts a scheduled encounter without a known round", () => {
    const withoutRound = { ...encounter, round: null };
    expect(getMyNextEncounterResponseSchema.parse({ encounter: withoutRound })).toEqual({
      encounter: withoutRound,
    });
  });
});

describe("encounterViewSchema administrative origin (#356)", () => {
  const view = {
    ...encounter,
    resolutionMode: null,
    officialMatches: [{ officialSlot: 1 as const, scheduledStartAt: encounter.scheduledStartAt }],
    score: [{ homeGoals: 3, awayGoals: 0 }],
    approvedResultId: "result-1",
    officialStateAt: "2026-09-07T04:00:00.000Z",
    administrativeDecision: { kind: "walkover" as const, winningTeamId: "team-home" },
    officialSlotSources: ["administrative" as const],
  };

  it("requires the administrative origin from the API", () => {
    expect(encounterViewSchema.parse(view)).toEqual(view);
    const { administrativeDecision: _decision, ...withoutDecision } = view;
    expect(encounterViewSchema.safeParse(withoutDecision).success).toBe(false);
  });

  it("reads a view from an API that predates it as a provider-only result", () => {
    const { administrativeDecision: _decision, officialSlotSources: _sources, ...legacy } = view;
    expect(encounterViewReadSchema.parse(legacy)).toMatchObject({
      administrativeDecision: null,
      officialSlotSources: [],
    });
  });
});

describe("listCompetitionEncountersResponseSchema", () => {
  it("accepts official scores for single and two-match series, and rejects empty score arrays", () => {
    const base = {
      competition: { id: "competition-1", name: "Liga Futrob", timeZone: "America/Lima" },
      encounters: [
        {
          encounterId: "enc-1",
          round: {
            id: "plan-1:stage:1:round:1",
            number: 1,
            total: 3,
            stage: { id: "plan-1:stage:1", kind: "league" as const, order: 1 },
          },
          scheduledStartAt: "2026-10-12T01:00:00.000Z",
          officialMatchCount: 2 as const,
          resolutionMode: "aggregate_score" as const,
          home: { teamId: "team-1", name: "Cuervos FC" },
          away: { teamId: "team-2", name: "Maderas FC" },
          status: "official" as const,
          score: [
            { homeGoals: 2, awayGoals: 1 },
            { homeGoals: 1, awayGoals: 0 },
          ],
          administrativeKind: "walkover" as const,
        },
        {
          encounterId: "enc-2",
          round: {
            id: "plan-1:stage:1:round:2",
            number: 2,
            total: 3,
            stage: { id: "plan-1:stage:1", kind: "league" as const, order: 1 },
          },
          scheduledStartAt: "2026-10-19T01:00:00.000Z",
          officialMatchCount: 1 as const,
          resolutionMode: null,
          home: { teamId: "team-2", name: "Maderas FC" },
          away: { teamId: "team-1", name: "Cuervos FC" },
          status: "scheduled" as const,
          score: null,
          administrativeKind: null,
        },
      ],
    };

    expect(listCompetitionEncountersResponseSchema.parse(base)).toEqual(base);
    expect(
      listCompetitionEncountersResponseSchema.safeParse({
        ...base,
        encounters: [{ ...base.encounters[0], score: [] }],
      }).success,
    ).toBe(false);
    expect(listCompetitionEncountersReadSchema.parse(base)).toEqual(base);
  });

  it("requires every field from the API but reads a response from one that predates them", () => {
    const legacy = {
      competition: { id: "competition-1", name: "Liga Futrob", timeZone: "America/Lima" },
      encounters: [
        {
          encounterId: "enc-1",
          round: { number: 1, total: 3 },
          scheduledStartAt: "2026-10-12T01:00:00.000Z",
          officialMatchCount: 1 as const,
          home: { teamId: "team-1", name: "Cuervos FC" },
          away: { teamId: "team-2", name: "Maderas FC" },
          status: "official" as const,
        },
      ],
    };

    expect(listCompetitionEncountersResponseSchema.safeParse(legacy).success).toBe(false);
    expect(listCompetitionEncountersReadSchema.parse(legacy).encounters).toEqual([
      {
        ...legacy.encounters[0],
        round: { id: null, number: 1, total: 3, stage: null },
        resolutionMode: null,
        score: null,
        administrativeKind: null,
      },
    ]);
  });
});

describe("listEncounterCandidatesResponseSchema", () => {
  it("validates ready, empty, connection, and provider mismatch outcomes", () => {
    const window = {
      from: "2026-09-14T02:00:00.000Z",
      to: "2026-09-15T14:00:00.000Z",
    };
    const windows = [window];
    expect(
      listEncounterCandidatesResponseSchema.parse({
        status: "ready",
        window,
        windows,
        candidates: [],
      }),
    ).toEqual({ status: "ready", window, windows, candidates: [] });
    expect(
      listEncounterCandidatesResponseSchema.safeParse({
        status: "ready",
        window,
        windows: [],
        candidates: [],
      }).success,
    ).toBe(false);
    expect(
      listEncounterCandidatesResponseSchema.parse({
        status: "clubs_not_connected",
        sides: ["home", "away"],
      }),
    ).toEqual({ status: "clubs_not_connected", sides: ["home", "away"] });
    expect(listEncounterCandidatesResponseSchema.parse({ status: "provider_mismatch" })).toEqual({
      status: "provider_mismatch",
    });
  });

  it("reads a ready list from an API that predates `windows` as one window (#360)", () => {
    const window = { from: "2026-09-14T14:00:00.000Z", to: "2026-09-15T02:00:00.000Z" };

    expect(
      listEncounterCandidatesReadSchema.parse({ status: "ready", window, candidates: [] }),
    ).toEqual({ status: "ready", window, windows: [window], candidates: [] });
    expect(listEncounterCandidatesReadSchema.parse({ status: "provider_mismatch" })).toEqual({
      status: "provider_mismatch",
    });
    expect(() =>
      listEncounterCandidatesResponseSchema.parse({ status: "ready", window, candidates: [] }),
    ).toThrow();
  });

  it("validates a safe candidate projection without provider player payloads", () => {
    const parsed = listEncounterCandidatesResponseSchema.parse({
      status: "ready",
      window: {
        from: "2026-09-14T02:00:00.000Z",
        to: "2026-09-15T14:00:00.000Z",
      },
      windows: [{ from: "2026-09-14T02:00:00.000Z", to: "2026-09-15T14:00:00.000Z" }],
      candidates: [
        {
          reference: { providerKey: "ea-clubs", externalId: "match-1" },
          occurredAt: "2026-09-14T20:00:00.000Z",
          home: { externalClubId: "club-1", name: "One", goals: 2, imageUrl: null },
          away: { externalClubId: "club-2", name: "Two", goals: 1, imageUrl: null },
          game: { edition: "FC 26", platform: "common-gen5", mode: "clubs" },
          metadata: {
            durationSeconds: 720,
            wasDisconnected: false,
            winnerByForfeit: false,
            completeness: "complete",
          },
          playerObservationCount: 22,
          players: [{ raw: "must not cross the contract" }],
        },
      ],
    });

    expect(parsed.status).toBe("ready");
    if (parsed.status !== "ready") return;
    expect(parsed.candidates[0]).not.toHaveProperty("players");
    expect(parsed.candidates[0]?.playerObservationCount).toBe(22);
  });
});

const scheduleChangeRequest = {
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
      proposedStartAt: "2026-09-21T21:30:00.000Z",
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

describe("schedule change request contracts", () => {
  it("accepts create input and strips an empty client time zone", () => {
    expect(
      createScheduleChangeRequestSchema.parse({
        requestingTeamId: "team-home",
        scope: { type: "official_match", officialSlot: 2 },
        proposedWallTime: { year: 2026, month: 9, day: 21, hour: 16, minute: 30, second: 0 },
        reason: "Team travel conflict",
        idempotencyKey: " idem-1 ",
      }),
    ).toEqual({
      requestingTeamId: "team-home",
      scope: { type: "official_match", officialSlot: 2 },
      proposedWallTime: { year: 2026, month: 9, day: 21, hour: 16, minute: 30, second: 0 },
      reason: "Team travel conflict",
      idempotencyKey: "idem-1",
    });
  });

  it("rejects an empty idempotency key and serializes list history without the key", () => {
    expect(
      createScheduleChangeRequestSchema.safeParse({
        requestingTeamId: "team-home",
        scope: { type: "entire_encounter" },
        proposedWallTime: { year: 2026, month: 9, day: 21, hour: 16, minute: 30, second: 0 },
        reason: "Team travel conflict",
        idempotencyKey: "   ",
      }).success,
    ).toBe(false);
    expect(
      listScheduleChangeRequestsResponseSchema.parse({
        requests: [{ ...scheduleChangeRequest, status: "rejected", idempotencyKey: "secret" }],
        creation: { blockedReason: "permission", teams: [], scopes: [] },
      }),
    ).toEqual({
      requests: [{ ...scheduleChangeRequest, status: "rejected" }],
      creation: { blockedReason: "permission", teams: [], scopes: [] },
    });
    expect(scheduleChangeRequestSchema.parse(scheduleChangeRequest)).not.toHaveProperty(
      "idempotencyKey",
    );
  });

  it("keeps the claimed capacity but drops any actor or role a command body carries", () => {
    expect(
      acceptScheduleChangeProposalRequestSchema.parse({
        expectedVersion: 2,
        commandKey: " accept-1 ",
        responder: { authority: "organizer", role: "superuser" },
        actorId: "actor-forged",
        role: "organizer",
      }),
    ).toEqual({
      expectedVersion: 2,
      commandKey: "accept-1",
      responder: { authority: "organizer" },
    });
    expect(
      acceptScheduleChangeProposalRequestSchema.safeParse({
        expectedVersion: 0,
        commandKey: "accept-1",
        responder: { authority: "organizer" },
      }).success,
    ).toBe(false);
  });
});

describe("organizer resolution contract", () => {
  it("requires the outcome payload and strips forged actor authority", () => {
    const command = { proposalId: "proposal-1", expectedVersion: 2, commandKey: " resolve-1 " };
    expect(
      resolveScheduleChangeRequestSchema.parse({
        ...command,
        actorId: "forged",
        resolution: { outcome: "schedule_kept", reason: " Keep current date " },
      }),
    ).toEqual({
      proposalId: "proposal-1",
      expectedVersion: 2,
      commandKey: "resolve-1",
      resolution: { outcome: "schedule_kept", reason: "Keep current date" },
    });
    for (const resolution of [
      { outcome: "schedule_set", reason: "New date" },
      { outcome: "walkover_intended", reason: "Opponent absent" },
      { outcome: "schedule_kept", reason: "   " },
      { outcome: "schedule_set", reason: "New date", proposedStartAt: "2026-10-20T10:00:00-05:00" },
    ]) {
      expect(resolveScheduleChangeRequestSchema.safeParse({ ...command, resolution }).success).toBe(
        false,
      );
    }
    expect(
      resolveScheduleChangeRequestSchema.parse({
        ...command,
        resolution: {
          outcome: "schedule_set",
          reason: "New date",
          proposedStartAt: "2026-10-20T15:00:00.000Z",
        },
      }).resolution,
    ).toEqual({
      outcome: "schedule_set",
      reason: "New date",
      proposedStartAt: "2026-10-20T15:00:00.000Z",
    });
  });
});
