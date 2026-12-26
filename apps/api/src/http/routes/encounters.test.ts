import {
  encounterViewSchema,
  getMatchCenterResponseSchema,
  listCompetitionEncountersResponseSchema,
  listEncounterCandidatesResponseSchema,
} from "@futrob/api-contracts";
import type { ProviderMatch } from "@futrob/game-data";
import { CandidateDataUnavailable, ListEncounterCandidatesUseCase } from "@futrob/results";
import { asFixtureStageId, generateFixturePlan } from "@futrob/scheduling";
import { performanceCompetition } from "@/testing/team-performance.fixture.ts";
import {
  asActorId,
  asCompetitionId,
  asEncounterId,
  asOrganizationId,
  asOfficialMatchSlotId,
  asTeamId,
  err,
  type AuthorizationPort,
} from "@futrob/shared-kernel";
import { describe, expect, it, vi } from "vite-plus/test";
import { InMemoryProviderMatchRepository } from "@/adapters/game-data/persistence/in-memory.repository.ts";
import {
  RepositoryProviderMatchReader,
  SchedulingEncounterReader,
} from "@/adapters/results/bridges.ts";
import { createApp } from "@/app.ts";
import { createModules } from "@/di/create-modules.ts";
import { parseResponse } from "@/http/parse-response.ts";
import { serviceHeaders, stubFetch } from "@/http/http-app.harness.ts";
import { competitionDraftFixture } from "@/testing/competition-draft.fixture.ts";

const authorization: AuthorizationPort = {
  async decide(request) {
    return {
      allowed: true,
      permission: request.permission,
      scope: request.scope,
      reason: "allowed",
    };
  },
  async getEffectiveAccess(input) {
    return { actorId: input.actorId, scope: input.scope, roles: [], permissions: [] };
  },
};

function match(
  externalMatchId: string,
  occurredAt: string,
  homeExternalClubId = "club-home",
  awayExternalClubId = "club-away",
): ProviderMatch {
  return {
    id: `id-${externalMatchId}`,
    provider: { key: "ea-clubs", externalMatchId },
    game: { edition: "FC 26", platform: "common-gen5", mode: "clubs" },
    occurredAt: new Date(occurredAt),
    home: {
      externalClubId: homeExternalClubId,
      name: `Club ${homeExternalClubId}`,
      goals: 2,
      imageUrl: null,
    },
    away: {
      externalClubId: awayExternalClubId,
      name: `Club ${awayExternalClubId}`,
      goals: 1,
      imageUrl: null,
    },
    players: [],
    metadata: {
      durationSeconds: 720,
      wasDisconnected: false,
      winnerByForfeit: false,
      completeness: "complete",
    },
  };
}

describe("GET /v1/encounters/:encounterId/candidates", () => {
  it("returns both orientations at inclusive window boundaries and excludes outside matches", async () => {
    const modules = createModules({
      fetcher: stubFetch,
      eaClubsBaseUrl: "https://proclubs.ea.com/api/fc",
      pool: undefined,
    });
    const encounterId = asEncounterId("encounter-candidates-1");
    const organizationId = asOrganizationId("organization-candidates-1");
    const competitionId = asCompetitionId("competition-candidates-1");
    const homeTeamId = asTeamId("team-home");
    const awayTeamId = asTeamId("team-away");
    await modules.competitions.repository.saveDraft(
      competitionDraftFixture({ id: competitionId, organizationId }),
    );
    await modules.scheduling.encounters.upsert({
      encounterId,
      organizationId,
      competitionId,
      homeTeamId,
      awayTeamId,
      scheduledStartAt: new Date("2026-09-14T20:00:00.000Z"),
      officialMatchCount: 1,
      stageId: asFixtureStageId("stage-1"),
    });
    for (const id of [homeTeamId, awayTeamId]) {
      await modules.teams.repositories.teams.save({
        id,
        organizationId,
        name: id,
        createdAt: new Date("2026-08-01T00:00:00.000Z"),
        createdByActorId: asActorId("organizer"),
        creationKey: null,
      });
    }
    await modules.teams.externalClubConnections.upsert({
      teamId: homeTeamId,
      providerKey: "ea-clubs",
      externalClubId: "club-home",
      externalClubName: "Home Club",
      gameEdition: "FC 26",
      platform: "common-gen5",
    });
    await modules.teams.externalClubConnections.upsert({
      teamId: awayTeamId,
      providerKey: "ea-clubs",
      externalClubId: "club-away",
      externalClubName: "Away Club",
      gameEdition: "FC 26",
      platform: "common-gen5",
    });

    const matches = new InMemoryProviderMatchRepository();
    await matches.upsertMany([
      match("at-from", "2026-09-14T14:00:00.000Z"),
      match("at-to-reversed", "2026-09-15T02:00:00.000Z", "club-away", "club-home"),
      match("before", "2026-09-14T13:59:59.999Z"),
      match("after", "2026-09-15T02:00:00.001Z"),
      match("other-club", "2026-09-14T20:00:00.000Z", "club-home", "club-other"),
      match("same-club", "2026-09-14T20:00:00.000Z", "club-home", "club-home"),
    ]);
    const providerMatches = new RepositoryProviderMatchReader(
      matches,
      modules.teams.externalClubConnections,
    );
    const unauthorizedApp = createApp({
      modules,
      checkDbHealth: () => Promise.resolve("skipped"),
      internalJobSecret: "test-internal-secret",
      correlationLogger: { info: () => undefined, error: () => undefined },
    });
    const unauthorized = await unauthorizedApp.request(`/v1/encounters/${encounterId}/candidates`, {
      headers: serviceHeaders("actor-from-another-organization"),
    });
    expect({ status: unauthorized.status, body: await unauthorized.json() }).toMatchObject({
      status: 404,
      body: { code: "results.encounter_not_found" },
    });

    const listEncounterCandidates = new ListEncounterCandidatesUseCase({
      encounterReader: new SchedulingEncounterReader(
        modules.scheduling.encounters,
        modules.scheduling.officialMatches,
        modules.teams.externalClubConnections,
        modules.competitions.resultSources,
      ),
      providerMatches,
      authorization,
    });
    const app = createApp({
      modules: {
        ...modules,
        results: { ...modules.results, listEncounterCandidates },
      },
      checkDbHealth: () => Promise.resolve("skipped"),
      internalJobSecret: "test-internal-secret",
      correlationLogger: { info: () => undefined, error: () => undefined },
    });

    const response = await app.request(`/v1/encounters/${encounterId}/candidates`, {
      headers: serviceHeaders("actor-candidates"),
    });
    const body = await parseResponse(listEncounterCandidatesResponseSchema, response);

    expect(response.status).toBe(200);
    expect(body.status).toBe("ready");
    if (body.status !== "ready") return;
    expect(body.window).toEqual({
      from: "2026-09-14T14:00:00.000Z",
      to: "2026-09-15T02:00:00.000Z",
    });
    expect(body.candidates.map((candidate) => candidate.reference.externalId).sort()).toEqual([
      "at-from",
      "at-to-reversed",
    ]);
  });
});

describe("GET /v1/organizations/:organizationId/encounters/:encounterId", () => {
  async function seededApp(allowedActorId: string) {
    const modules = createModules({
      fetcher: stubFetch,
      eaClubsBaseUrl: "https://proclubs.ea.com/api/fc",
      pool: undefined,
    });
    const encounterId = asEncounterId("encounter-view-1");
    const organizationId = asOrganizationId("organization-view-1");
    const competitionId = asCompetitionId("competition-view-1");
    const homeTeamId = asTeamId("team-view-home");
    const awayTeamId = asTeamId("team-view-away");
    const createdAt = new Date("2026-09-01T00:00:00.000Z");
    for (const [id, name] of [
      [homeTeamId, "Cuervos FC"],
      [awayTeamId, "Maderas FC"],
    ] as const) {
      await modules.teams.repositories.teams.save({
        id,
        organizationId,
        name,
        createdAt,
        createdByActorId: asActorId(allowedActorId),
        creationKey: null,
      });
    }
    await modules.scheduling.encounters.upsert({
      encounterId,
      organizationId,
      competitionId,
      homeTeamId,
      awayTeamId,
      scheduledStartAt: new Date("2026-09-14T20:00:00.000Z"),
      officialMatchCount: 2,
      stageId: asFixtureStageId("stage-1"),
    });
    await modules.scheduling.officialMatches.upsertMany(
      ([1, 2] as const).map((slot) => ({
        id: asOfficialMatchSlotId(`slot-view-${slot}`),
        encounterId,
        organizationId,
        competitionId,
        slot,
        status: "scheduled" as const,
        scheduledStartAt: new Date(
          slot === 1 ? "2026-09-14T20:00:00.000Z" : "2026-09-16T22:30:00.000Z",
        ),
        createdAt,
      })),
    );
    vi.spyOn(modules.authorization.port, "decide").mockImplementation(async (request) => {
      const allowed = request.actorId === allowedActorId;
      return {
        allowed,
        permission: request.permission,
        scope: request.scope,
        reason: allowed ? "allowed" : "denied",
      };
    });
    const app = createApp({
      modules,
      checkDbHealth: () => Promise.resolve("skipped"),
      internalJobSecret: "test-internal-secret",
      correlationLogger: { info: () => undefined, error: () => undefined },
    });
    return {
      app,
      modules,
      ids: { encounterId, organizationId, competitionId, homeTeamId, awayTeamId },
      path: `/v1/organizations/${organizationId}/encounters/${encounterId}`,
    };
  }

  it("names both Teams and returns each slot's own start to a reader", async () => {
    const { app, path } = await seededApp("actor-reader");

    const response = await app.request(path, { headers: serviceHeaders("actor-reader") });
    const body = await parseResponse(encounterViewSchema, response);

    expect(response.status).toBe(200);
    expect({
      home: body.home.name,
      away: body.away.name,
      slots: body.officialMatches,
      start: body.scheduledStartAt,
      score: body.score,
    }).toEqual({
      home: "Cuervos FC",
      away: "Maderas FC",
      slots: [
        { officialSlot: 1, scheduledStartAt: "2026-09-14T20:00:00.000Z" },
        { officialSlot: 2, scheduledStartAt: "2026-09-16T22:30:00.000Z" },
      ],
      start: "2026-09-14T20:00:00.000Z",
      score: null,
    });
  });

  it("keeps the approved revision's per-slot scores after a team re-links its EA club", async () => {
    const { app, modules, ids, path } = await seededApp("actor-reader");
    await modules.results.results.append({
      id: "official-result-1",
      encounterId: ids.encounterId,
      organizationId: ids.organizationId,
      competitionId: ids.competitionId,
      revision: 1,
      status: "approved",
      approvedAt: new Date("2026-09-17T00:00:00.000Z"),
      approvedBy: asActorId("actor-operator"),
      slots: [
        {
          officialSlot: 1,
          providerMatchRef: { providerKey: "ea-clubs", externalId: "m-1" },
          homeExternalClubId: "club-cuervos-old",
          awayExternalClubId: "club-maderas-old",
          homeGoals: 1,
          awayGoals: 0,
          occurredAt: new Date("2026-09-14T20:10:00.000Z"),
          gameEdition: "FC 26",
          platform: "common-gen5",
          players: [],
          homeTeamId: ids.homeTeamId,
          awayTeamId: ids.awayTeamId,
        },
        {
          officialSlot: 2,
          providerMatchRef: { providerKey: "ea-clubs", externalId: "m-2" },
          homeExternalClubId: "club-maderas-old",
          awayExternalClubId: "club-cuervos-old",
          homeGoals: 2,
          awayGoals: 0,
          occurredAt: new Date("2026-09-16T22:40:00.000Z"),
          gameEdition: "FC 26",
          platform: "common-gen5",
          players: [],
          homeTeamId: ids.awayTeamId,
          awayTeamId: ids.homeTeamId,
        },
      ],
    });
    // Home re-links to a brand-new EA club; away has no club linked at all.
    await modules.teams.externalClubConnections.upsert({
      teamId: ids.homeTeamId,
      providerKey: "ea-clubs",
      externalClubId: "club-cuervos-relinked",
      externalClubName: "Cuervos Nuevo EA",
      gameEdition: "FC 26",
      platform: "common-gen5",
    });

    const response = await app.request(path, { headers: serviceHeaders("actor-reader") });
    const body = await parseResponse(encounterViewSchema, response);

    expect(response.status).toBe(200);
    expect(body.score).toEqual([
      { homeGoals: 1, awayGoals: 0 },
      { homeGoals: 0, awayGoals: 2 },
    ]);
  });

  it("hides the Encounter from an actor without read access and from another organization", async () => {
    const { app, path } = await seededApp("actor-reader");

    const denied = await app.request(path, { headers: serviceHeaders("actor-outsider") });
    const otherOrganization = await app.request(
      path.replace("organization-view-1", "organization-other"),
      { headers: serviceHeaders("actor-reader") },
    );

    expect([
      { status: denied.status, body: await denied.json() },
      { status: otherOrganization.status, body: await otherOrganization.json() },
    ]).toMatchObject([
      { status: 404, body: { code: "scheduling.encounter_not_found" } },
      { status: 404, body: { code: "scheduling.encounter_not_found" } },
    ]);
  });

  it("serves composite GET /match-center and hides it without encounters.read (#406)", async () => {
    const { app, path } = await seededApp("actor-reader");

    const denied = await app.request(`${path}/match-center`, {
      headers: serviceHeaders("actor-outsider"),
    });
    expect(denied.status).toBe(404);

    const response = await app.request(`${path}/match-center`, {
      headers: serviceHeaders("actor-reader"),
    });
    expect(response.status).toBe(200);
    const body = await parseResponse(getMatchCenterResponseSchema, response);
    expect(body.encounter.home.name).toBe("Cuervos FC");
    expect(body.encounter.away.name).toBe("Maderas FC");
    expect(body.candidates.status).toBe("ready");
    expect(body.scheduleChanges.status).toBe("ready");
    expect(body.access).toEqual({
      homeCanPropose: false,
      awayCanPropose: false,
      canApproveResults: false,
    });
    expect(body.teamSelections).toEqual({
      home: { status: "not_applicable" },
      away: { status: "not_applicable" },
    });
    expect(body.operatorSelection).toEqual({ status: "not_applicable" });
  });

  it("reads the Encounter snapshot once for the candidates and all three selections", async () => {
    const { app, modules, path } = await seededApp("actor-reader");
    vi.spyOn(modules.authorization.getEffectiveAccessBatch, "execute").mockImplementation(
      async ({ actorId, requests }) =>
        requests.map(({ scope, permissions = [] }) => ({
          actorId,
          scope,
          roles: [],
          permissions: permissions.map((permission) => ({
            permission,
            allowed: true,
            decidedAt: "encounter",
          })),
        })),
    );
    const sourceReads = vi.spyOn(modules.competitions.resultSources, "findResultSources");
    const selectionReads = vi.spyOn(modules.officialSelection.get, "execute");

    const response = await app.request(`${path}/match-center`, {
      headers: serviceHeaders("actor-reader"),
    });
    const body = await parseResponse(getMatchCenterResponseSchema, response);

    expect(body.candidates.status).toBe("ready");
    expect(body.operatorSelection.status).toBe("ready");
    expect(selectionReads).toHaveBeenCalledTimes(3);
    expect(sourceReads).toHaveBeenCalledTimes(1);
  });

  it("maps CandidateDataUnavailable to recoverable unavailable status in GET /match-center (#406)", async () => {
    const { app, modules, path } = await seededApp("actor-reader");
    vi.spyOn(modules.results.listEncounterCandidates, "execute").mockResolvedValueOnce(
      err(
        new CandidateDataUnavailable({
          code: "results.candidate_data_unavailable",
          message: "EA provider read failed",
        }),
      ),
    );

    const response = await app.request(`${path}/match-center`, {
      headers: serviceHeaders("actor-reader"),
    });
    expect(response.status).toBe(200);
    const body = await parseResponse(getMatchCenterResponseSchema, response);
    expect(body.encounter.encounterId).toBe("encounter-view-1");
    expect(body.candidates).toEqual({ status: "unavailable" });
  });

  it("bounds authorization and score/team reads per page when paginating encounters with denied items (#406)", async () => {
    const { app, modules, ids } = await seededApp("actor-reader");
    const fixtureDraft = performanceCompetition();
    await modules.competitions.repository.saveDraft({
      competition: {
        ...fixtureDraft.competition,
        id: ids.competitionId,
        organizationId: ids.organizationId,
        name: "Liga Acotada",
      },
      rules: { ...fixtureDraft.rules, competitionId: ids.competitionId },
    });
    const extraTeams = [asTeamId("team-view-3"), asTeamId("team-view-4")] as const;
    for (const [index, teamId] of extraTeams.entries()) {
      await modules.teams.repositories.teams.save({
        id: teamId,
        organizationId: ids.organizationId,
        name: `Equipo ${index + 3}`,
        createdAt: new Date("2026-09-01T00:00:00.000Z"),
        createdByActorId: asActorId("actor-reader"),
        creationKey: null,
      });
    }
    const plan = generateFixturePlan({
      organizationId: ids.organizationId,
      competitionId: ids.competitionId,
      generationVersion: 1,
      rulesVersion: 1,
      format: "league",
      timeZone: "America/Lima",
      startsAt: new Date("2026-09-14T20:00:00.000Z"),
      roundIntervalDays: 7,
      officialMatchCounts: { regular: 1, knockout: 1 },
      resolutionModes: { regular: "independent_matches", knockout: "independent_matches" },
      seed: [ids.homeTeamId, ids.awayTeamId, ...extraTeams],
      homeAndAway: false,
    });
    await modules.scheduling.fixturePlans.save(plan);
    // 4 teams = 6 encounters; deny the 2nd encounter in round 1 to verify chunked refilling.
    const deniedEncounterId = plan.stages[0]!.rounds[0]!.encounters[1]!.id;
    const decideEachSpy = vi
      .spyOn(modules.authorization.port, "decideEach")
      .mockImplementation(async (request) =>
        request.scopes.map((scope) => {
          const allowed =
            request.actorId === "actor-reader" && scope.encounterId !== deniedEncounterId;
          return {
            allowed,
            permission: request.permission,
            scope,
            reason: allowed ? "allowed" : "denied",
          };
        }),
      );
    const scoresByEncountersSpy = vi.spyOn(
      modules.results.officialResultReader,
      "listScoresByEncounters",
    );
    const listUrl = `/v1/organizations/${ids.organizationId}/competitions/${ids.competitionId}/encounters`;

    // Page 1 (limit=2): must NOT authorize all 6 encounters or fetch scores for the whole fixture.
    const page1 = await parseResponse(
      listCompetitionEncountersResponseSchema,
      await app.request(`${listUrl}?limit=2`, { headers: serviceHeaders("actor-reader") }),
    );
    expect(page1.encounters).toHaveLength(2);
    expect(page1.encounters.some((e) => e.encounterId === deniedEncounterId)).toBe(false);
    expect(typeof page1.nextCursor).toBe("string");
    // The page and its look-ahead row are decided in one batch, never one call per gap.
    expect(decideEachSpy).toHaveBeenCalledTimes(1);
    expect(scoresByEncountersSpy).toHaveBeenCalledWith(
      ids.competitionId,
      page1.encounters.map((e) => e.encounterId),
      ids.organizationId,
    );

    // Walk remaining pages and confirm every readable encounter (5 total) appears once in order.
    const collected = [...page1.encounters];
    let cursor = page1.nextCursor;
    while (cursor) {
      const nextPage = await parseResponse(
        listCompetitionEncountersResponseSchema,
        await app.request(`${listUrl}?limit=2&cursor=${encodeURIComponent(cursor)}`, {
          headers: serviceHeaders("actor-reader"),
        }),
      );
      collected.push(...nextPage.encounters);
      cursor = nextPage.nextCursor ?? null;
    }
    expect(collected).toHaveLength(5);
    expect(collected.some((e) => e.encounterId === deniedEncounterId)).toBe(false);
    expect(new Set(collected.map((e) => e.encounterId)).size).toBe(5);

    // A reader who sees one Encounter: limit=1 still decides the fixture in one batch,
    // returns that row and no cursor.
    const visibleEncounterId = plan.stages[0]!.rounds[1]!.encounters[0]!.id;
    decideEachSpy.mockClear();
    decideEachSpy.mockImplementation(async (request) =>
      request.scopes.map((scope) => {
        const allowed = scope.encounterId === visibleEncounterId;
        return {
          allowed,
          permission: request.permission,
          scope,
          reason: allowed ? "allowed" : "denied",
        };
      }),
    );
    const single = await parseResponse(
      listCompetitionEncountersResponseSchema,
      await app.request(`${listUrl}?limit=1`, { headers: serviceHeaders("actor-reader") }),
    );
    expect(single.encounters.map((e) => e.encounterId)).toEqual([visibleEncounterId]);
    expect(single.nextCursor).toBeNull();
    expect(decideEachSpy).toHaveBeenCalledTimes(1);
  });

  it("paginates competition encounters with opt-in limit/cursor and omits nextCursor on legacy calls (#406)", async () => {
    const { app, modules, ids } = await seededApp("actor-reader");
    const fixtureDraft = performanceCompetition();
    await modules.competitions.repository.saveDraft({
      competition: {
        ...fixtureDraft.competition,
        id: ids.competitionId,
        organizationId: ids.organizationId,
        name: "Liga Paginada",
      },
      rules: { ...fixtureDraft.rules, competitionId: ids.competitionId },
    });
    const thirdTeamId = asTeamId("team-view-third");
    await modules.teams.repositories.teams.save({
      id: thirdTeamId,
      organizationId: ids.organizationId,
      name: "Tigres FC",
      createdAt: new Date("2026-09-01T00:00:00.000Z"),
      createdByActorId: asActorId("actor-reader"),
      creationKey: null,
    });
    await modules.scheduling.fixturePlans.save(
      generateFixturePlan({
        organizationId: ids.organizationId,
        competitionId: ids.competitionId,
        generationVersion: 1,
        rulesVersion: 1,
        format: "league",
        timeZone: "America/Lima",
        startsAt: new Date("2026-09-14T20:00:00.000Z"),
        roundIntervalDays: 7,
        officialMatchCounts: { regular: 1, knockout: 1 },
        resolutionModes: { regular: "independent_matches", knockout: "independent_matches" },
        seed: [ids.homeTeamId, ids.awayTeamId, thirdTeamId],
        homeAndAway: false,
      }),
    );
    vi.spyOn(modules.authorization.port, "decideEach").mockImplementation(async (request) =>
      request.scopes.map((scope) => {
        const allowed = request.actorId === "actor-reader";
        return {
          allowed,
          permission: request.permission,
          scope,
          reason: allowed ? "allowed" : "denied",
        };
      }),
    );
    const listUrl = `/v1/organizations/${ids.organizationId}/competitions/${ids.competitionId}/encounters`;

    const legacy = await parseResponse(
      listCompetitionEncountersResponseSchema,
      await app.request(listUrl, { headers: serviceHeaders("actor-reader") }),
    );
    expect(legacy.encounters).toHaveLength(3);
    expect(legacy.nextCursor).toBeUndefined();

    const page1 = await parseResponse(
      listCompetitionEncountersResponseSchema,
      await app.request(`${listUrl}?limit=2`, { headers: serviceHeaders("actor-reader") }),
    );
    expect(page1.encounters).toHaveLength(2);
    expect(typeof page1.nextCursor).toBe("string");

    const page2 = await parseResponse(
      listCompetitionEncountersResponseSchema,
      await app.request(`${listUrl}?limit=2&cursor=${encodeURIComponent(page1.nextCursor!)}`, {
        headers: serviceHeaders("actor-reader"),
      }),
    );
    expect(page2.encounters).toHaveLength(1);
    expect(page2.nextCursor).toBeNull();
    expect([...page1.encounters, ...page2.encounters].map((e) => e.encounterId)).toEqual(
      legacy.encounters.map((e) => e.encounterId),
    );

    const invalid = await app.request(`${listUrl}?limit=2&cursor=bad-cursor`, {
      headers: serviceHeaders("actor-reader"),
    });
    expect(invalid.status).toBe(400);
  });
});
