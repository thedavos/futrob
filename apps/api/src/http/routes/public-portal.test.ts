import { createOrganizationCompetitionFixture } from "@/http/organization-competition.fixture.ts";
import {
  apiErrorSchema,
  getPublicCalendarResponseSchema,
  getPublicFixtureResponseSchema,
  getPublicResultResponseSchema,
  getPublicCompetitionResponseSchema,
  getPublicCoverResponseSchema,
  getPublicOrganizationResponseSchema,
  getPublicStandingsResponseSchema,
  getPublicTeamResponseSchema,
  getPublicBracketResponseSchema,
  getPublicRankingResponseSchema,
  getPublicRulesResponseSchema,
  getPublicTeamsResponseSchema,
  listPublicCompetitionsResponseSchema,
  publicStandingRowSchema,
  resolvePublicMediaResponseSchema,
  type GetPublicCalendarResponse,
} from "@futrob/api-contracts";
import { z } from "zod";
import { createFutrobClient } from "@futrob/sdk";
import {
  asActorId,
  asCompetitionId,
  asOrganizationId,
  asTeamId,
  type TeamId,
} from "@futrob/shared-kernel";
import { parseOrganizationSlug } from "@futrob/organizations";
import type { ProviderMatchRepository } from "@futrob/game-data";
import type { FixtureEncounter, FixturePlan } from "@futrob/scheduling";
import {
  COMPETITION_STANDING_FORMULA_VERSION,
  competitionWideStandingTable,
  RANKING_FORMULA_VERSION,
} from "@futrob/statistics";
import { describe, expect, it, vi } from "vite-plus/test";
import { InMemoryProviderMatchRepository } from "@/adapters/game-data/persistence/in-memory.repository.ts";
import { providerMatch } from "@/di/official-selection.composition.fixture.ts";
import { createApp } from "@/app.ts";
import { createModules } from "@/di/create-modules.ts";
import { expectMatchesOpenApi } from "@/http/contract/openapi-contract.ts";
import {
  INTERNAL_JOB_SECRET,
  onboardingCompetition,
  serviceHeaders,
  stubFetch,
} from "@/http/http-app.harness.ts";
import { parseResponse } from "@/http/parse-response.ts";
import { deferred } from "@/testing/deferred.ts";
import { PUBLIC_READ_CACHE_CONTROL } from "@/utils/http-response.ts";

/** `GET …/standings` as validated by clients released before #359: strict, without `tables`. */
const legacyPublicStandingsSchema = z.strictObject({
  standings: z.strictObject({
    rows: z.array(publicStandingRowSchema),
    swiss: z
      .strictObject({
        roundsTotal: z.number().int().nonnegative(),
        roundsCompleted: z.number().int().nonnegative(),
        currentRound: z.number().int().positive().nullable(),
        isFinal: z.boolean(),
      })
      .nullable(),
    qualifyingSpots: z.number().int().positive().nullable().default(null),
    updatedAt: z.string().datetime().nullable(),
  }),
});

const ORGANIZER = "actor-public-organizer";
const EXTERNAL_MATCH_ID = "ea-match-secret-9931";
const EXTERNAL_CLUB_ID = "ea-club-secret-7712";
const PLAYER_NAME = "ea-player-secret-name";
/** A crest a player sent when linking a club, already on the EA crest CDN of its edition. */
const DECLARED_CREST =
  "https://eafc26.content.easports.com/fc/fltOnlineAssets/26E4D4D6-8DBB-4A9A-BD99-9C47D3AA341D/2026/fcweb/crests/256x256/l131001.png";

const PORTADA_KEYS = [
  "approvedTeamCount",
  "coverPreset",
  "endsOn",
  "format",
  "gameEdition",
  "name",
  "platform",
  "region",
  "startsOn",
  "status",
  "timeZone",
];

const rules = {
  regularStage: {
    officialMatchesPerEncounter: 1,
    resolutionMode: "independent_matches",
    winPoints: 3,
    drawPoints: 1,
    lossPoints: 0,
    allowRescheduling: true,
    maxReschedulesPerTeam: 2,
    minimumRescheduleNoticeHours: 12,
    rescheduleProposalExpiryHours: 12,
    rescheduleRequiresOpponentApproval: true,
    rescheduleRequiresOrganizerApproval: false,
  },
  knockoutStage: null,
  maxRosterSize: 16,
};

const WEB_BASE_URL = "https://futrob.test";

async function setup(options: {
  readonly graphics?: boolean;
  readonly publish: boolean;
  readonly format?: "league" | "knockout";
  readonly providerMatches?: ProviderMatchRepository;
  readonly fetcher?: typeof fetch;
  readonly clock?: { now(): Date };
}) {
  const format = options.format ?? "league";
  const competitionRules =
    format === "knockout"
      ? { ...rules, regularStage: null, knockoutStage: rules.regularStage }
      : rules;
  const modules = createModules({
    pool: undefined,
    fetcher: options.fetcher ?? stubFetch,
    eaClubsBaseUrl: "https://provider.invalid",
    providerMatches: options.providerMatches,
    clock: options.clock,
  });
  const createPortalApp = (resultGraphicsEnabled?: boolean) =>
    createApp({
      modules,
      resultGraphicsEnabled,
      correlationLogger: { info() {}, error() {} },
      internalJobSecret: INTERNAL_JOB_SECRET,
      checkDbHealth: async () => "skipped",
      // A trailing slash, as an operator may configure it, must not double the path separator.
      webBaseUrl: `${WEB_BASE_URL}/`,
    });
  const app = createPortalApp(options.graphics ?? true);
  const privateRequest = (path: string, init: RequestInit = {}) =>
    app.request(`/v1${path}`, { ...init, headers: serviceHeaders(ORGANIZER) });

  const created = await createOrganizationCompetitionFixture(app, {
    headers: serviceHeaders(ORGANIZER),
    method: "POST",
    body: JSON.stringify({
      name: "Organizacion Privada SAC",
      competition: { ...onboardingCompetition, name: "Copa Barranco", format },
      gameAccount: null,
    }),
  });
  const { organizationId } = created;
  const competitionId = created.competition.competition.id;
  const base = `/organizations/${organizationId}/competitions/${competitionId}`;
  await privateRequest(base, {
    method: "PATCH",
    body: JSON.stringify({
      ...onboardingCompetition,
      name: "Copa Barranco",
      format,
      rules: competitionRules,
    }),
  });
  for (const [name, creationKey] of [
    ["Barranco FC", "public-alpha"],
    ["Surquillo United", "public-beta"],
    ["Miraflores CF", "public-gamma"],
  ] as const) {
    await privateRequest(`${base}/participants`, {
      method: "POST",
      body: JSON.stringify({ kind: "new-team", name, creationKey }),
    });
  }
  if (options.publish) {
    expect((await privateRequest(`${base}/publish`, { method: "POST" })).status).toBe(200);
    const fixture = await privateRequest(`${base}/fixture`, {
      method: "POST",
      body: JSON.stringify({
        generationVersion: 1,
        startsAt: "2026-09-01T01:00:00.000Z",
        roundIntervalDays: 7,
        homeAndAway: false,
      }),
    });
    expect(fixture.status).toBe(200);
  }
  const organization = await modules.organizations.repositories.organizations.getById(
    asOrganizationId(organizationId),
  );
  if (!organization) throw new Error("organization fixture missing");
  const publicReader = (server: typeof app) => ({
    app: server,
    anonymous: (path: string) =>
      server.request(`/v1/public/organizations/${organization.slug}/competitions${path}`),
  });
  return {
    ...publicReader(app),
    withoutGraphics: () => publicReader(createPortalApp()),
    modules,
    organizationId,
    competitionId,
    base,
    slug: organization.slug,
    privateRequest,
  };
}

const PUBLIC_SUFFIXES = [
  "",
  "/standings",
  "/calendar",
  "/teams",
  "/rules",
  "/bracket",
  "/rankings/scorer",
];

const PUBLIC_PATH = "/public/organizations/{organizationSlug}/competitions/{competitionKey}";

describe("public portal reads", () => {
  it("lists a published competition by public address only, and drops it once it is no longer public", async () => {
    const { app, modules, organizationId, competitionId, slug } = await setup({ publish: true });
    const list = () => app.request("/v1/public/competitions");

    const response = await list();

    expect(response.status).toBe(200);
    await expectMatchesOpenApi(response, "get", "/public/competitions");
    expect(response.headers.get("cache-control")).toBe(PUBLIC_READ_CACHE_CONTROL);
    const raw = await response.clone().text();
    const body = await parseResponse(listPublicCompetitionsResponseSchema, response);
    expect(body.competitions).toEqual([
      { organizationSlug: slug, competitionKey: competitionId, updatedAt: expect.any(String) },
    ]);
    for (const secret of [organizationId, ORGANIZER, "Copa Barranco", "Organizacion Privada SAC"]) {
      expect(raw).not.toContain(secret);
    }

    const stored = await modules.competitions.repository.findById(
      asOrganizationId(organizationId),
      asCompetitionId(competitionId),
    );
    if (!stored) throw new Error("competition fixture missing");
    const archived = await modules.competitions.repository.changeStatus(
      { ...stored, competition: { ...stored.competition, status: "archived" } },
      "published",
    );
    expect(archived?.competition.status).toBe("archived");

    const after = await parseResponse(listPublicCompetitionsResponseSchema, await list());
    expect(after.competitions).toEqual([]);
  });

  it("does not list a draft", async () => {
    const { app } = await setup({ publish: false });

    const body = await parseResponse(
      listPublicCompetitionsResponseSchema,
      await app.request("/v1/public/competitions"),
    );

    expect(body.competitions).toEqual([]);
  });

  it("serves the portada to an anonymous caller with only allowlisted keys", async () => {
    const { anonymous, organizationId, competitionId } = await setup({ publish: true });

    const response = await anonymous(`/${competitionId}`);

    expect(response.status).toBe(200);
    await expectMatchesOpenApi(response, "get", PUBLIC_PATH);
    expect(response.headers.get("cache-control")).toBe(PUBLIC_READ_CACHE_CONTROL);
    expect(response.headers.get("set-cookie")).toBeNull();
    const raw = await response.clone().text();
    const body = await parseResponse(getPublicCompetitionResponseSchema, response);
    expect(Object.keys(body)).toEqual(["competition"]);
    expect(Object.keys(body.competition).sort()).toEqual(PORTADA_KEYS);
    expect(body.competition).toMatchObject({
      name: "Copa Barranco",
      status: "published",
      approvedTeamCount: 3,
    });
    for (const secret of [
      organizationId,
      ORGANIZER,
      "Organizacion Privada SAC",
      "organizationId",
      "createdByActorId",
      "creationKey",
    ]) {
      expect(raw).not.toContain(secret);
    }
  });

  it("answers 404 for an unpublished competition on every public resource, revealing nothing", async () => {
    const { anonymous, competitionId } = await setup({ publish: false });

    for (const suffix of PUBLIC_SUFFIXES) {
      const response = await anonymous(`/${competitionId}${suffix}`);
      expect(response.status).toBe(404);
      await expectMatchesOpenApi(
        response,
        "get",
        `${PUBLIC_PATH}${suffix.replace("/scorer", "/{kind}")}`,
      );
      expect(response.headers.get("cache-control")).toBe("no-store");
      const raw = await response.clone().text();
      expect(await response.json()).toMatchObject({ code: "public_portal.competition_not_found" });
      for (const hidden of ["Copa Barranco", "Barranco FC", "organizationId", ORGANIZER]) {
        expect(raw).not.toContain(hidden);
      }
    }
  });

  it("keeps a competition in registration out of the portal even though signed-in actors can discover it", async () => {
    const { app, anonymous, competitionId, base } = await setup({ publish: false });
    const open = await app.request(`/v1${base}/registration/open`, {
      method: "POST",
      headers: serviceHeaders(ORGANIZER),
    });
    expect(open.status).toBe(200);
    const discoverable = await app.request(`/v1/competitions/explore/${competitionId}`, {
      headers: serviceHeaders("actor-visitor"),
    });
    expect(discoverable.status).toBe(200);

    for (const suffix of PUBLIC_SUFFIXES) {
      const response = await anonymous(`/${competitionId}${suffix}`);
      expect({ suffix, status: response.status }).toEqual({ suffix, status: 404 });
    }
  });

  it("makes a missing competition indistinguishable from an unpublished one", async () => {
    const { anonymous, competitionId } = await setup({ publish: false });

    const draft = await anonymous(`/${competitionId}`);
    const missing = await anonymous("/does-not-exist");

    expect(missing.status).toBe(draft.status);
    const { requestId: _missingRequest, ...missingBody } = apiErrorSchema.parse(
      await missing.json(),
    );
    const { requestId: _draftRequest, ...draftBody } = apiErrorSchema.parse(await draft.json());
    expect(missingBody).toEqual(draftBody);
  });

  it("serves the calendar with public names only, hiding fixture and result internals", async () => {
    const { anonymous, modules, organizationId, competitionId } = await setup({ publish: true });
    const plans = await modules.scheduling.fixturePlans.listActive(
      asOrganizationId(organizationId),
      asCompetitionId(competitionId),
    );
    const firstEncounter = plans[0]?.stages[0]?.rounds[0]?.encounters.find(
      (encounter) => encounter.home.kind === "team" && encounter.away.kind === "team",
    );
    expect(firstEncounter).toBeDefined();
    if (firstEncounter?.home.kind !== "team" || firstEncounter.away.kind !== "team") return;
    await modules.results.results.append({
      id: "official-result-secret-id",
      encounterId: firstEncounter.id,
      organizationId: asOrganizationId(organizationId),
      competitionId: asCompetitionId(competitionId),
      revision: 1,
      status: "approved",
      approvedAt: new Date("2026-09-02T00:00:00Z"),
      approvedBy: asActorId("approver-secret-actor"),
      slots: [
        {
          officialSlot: 1,
          providerMatchRef: { providerKey: "ea-clubs", externalId: EXTERNAL_MATCH_ID },
          homeExternalClubId: EXTERNAL_CLUB_ID,
          awayExternalClubId: "ea-club-other",
          homeTeamId: firstEncounter.home.teamId,
          awayTeamId: firstEncounter.away.teamId,
          homeGoals: 3,
          awayGoals: 1,
          occurredAt: new Date("2026-09-01T02:00:00Z"),
          gameEdition: "fc26",
          platform: "playstation",
          players: [
            {
              externalPlayerId: "ea-player-id",
              displayName: PLAYER_NAME,
              externalClubId: EXTERNAL_CLUB_ID,
              position: null,
              minutesPlayed: 90,
              goals: 1,
              assists: null,
              shots: null,
              passAttempts: null,
              passesMade: null,
              tackleAttempts: null,
              tacklesMade: null,
              saves: null,
              yellowCards: null,
              redCards: null,
              isMvp: null,
              rating: null,
            },
          ],
        },
      ],
    });

    const response = await anonymous(`/${competitionId}/calendar`);

    expect(response.status).toBe(200);
    await expectMatchesOpenApi(response, "get", `${PUBLIC_PATH}/calendar`);
    expect(response.headers.get("cache-control")).toBe(PUBLIC_READ_CACHE_CONTROL);
    const raw = await response.clone().text();
    const body: GetPublicCalendarResponse = await parseResponse(
      getPublicCalendarResponseSchema,
      response,
    );
    expect(body.calendar.timeZone).toBe("America/Lima");
    expect(body.calendar.entries).toHaveLength(3);
    const names = new Set(["Barranco FC", "Surquillo United", "Miraflores CF"]);
    for (const entry of body.calendar.entries) {
      expect(Object.keys(entry).sort()).toEqual([
        "awayTeamName",
        "homeTeamName",
        "roundNumber",
        "scheduledStartAt",
        "score",
        "status",
      ]);
      expect(names.has(entry.homeTeamName)).toBe(true);
      expect(names.has(entry.awayTeamName)).toBe(true);
    }
    expect(
      body.calendar.entries
        .filter((entry) => entry.status === "official")
        .map((entry) => entry.score),
    ).toEqual([[{ homeGoals: 3, awayGoals: 1 }]]);
    expect(body.calendar.entries.map((entry) => entry.scheduledStartAt)).toEqual(
      [...body.calendar.entries.map((entry) => entry.scheduledStartAt)].sort(),
    );
    for (const secret of [
      EXTERNAL_MATCH_ID,
      EXTERNAL_CLUB_ID,
      PLAYER_NAME,
      "official-result-secret-id",
      "approver-secret-actor",
      "slots",
      "providerMatchRef",
      "approvedBy",
      "candidates",
      "fixturePlanId",
      firstEncounter.id,
      organizationId,
      competitionId,
    ]) {
      expect(raw).not.toContain(secret);
    }
    expect(raw).not.toContain(plans[0]?.id ?? "missing-plan");
  });

  it("says a walkover was administrative only with include=origin, without its reason (#356)", async () => {
    const { anonymous, modules, organizationId, competitionId } = await setup({ publish: true });
    const plans = await modules.scheduling.fixturePlans.listActive(
      asOrganizationId(organizationId),
      asCompetitionId(competitionId),
    );
    const firstEncounter = plans[0]?.stages[0]?.rounds[0]?.encounters.find(
      (encounter) => encounter.home.kind === "team" && encounter.away.kind === "team",
    );
    if (firstEncounter?.home.kind !== "team" || firstEncounter.away.kind !== "team") {
      throw new Error("fixture has no paired Encounter");
    }
    await modules.results.results.append({
      id: "official-result-secret-id",
      encounterId: firstEncounter.id,
      organizationId: asOrganizationId(organizationId),
      competitionId: asCompetitionId(competitionId),
      revision: 1,
      status: "approved",
      approvedAt: new Date("2026-09-02T00:00:00Z"),
      approvedBy: asActorId("approver-secret-actor"),
      approvalBasis: "administrative",
      administrativeDecision: { kind: "walkover", winningTeamId: firstEncounter.home.teamId },
      slots: [
        {
          officialSlot: 1,
          source: "administrative",
          homeTeamId: firstEncounter.home.teamId,
          awayTeamId: firstEncounter.away.teamId,
          homeGoals: 3,
          awayGoals: 0,
          occurredAt: new Date("2026-09-01T02:00:00Z"),
          players: [],
        },
      ],
    });

    const legacy = await anonymous(`/${competitionId}/calendar`);
    await expectMatchesOpenApi(legacy.clone(), "get", `${PUBLIC_PATH}/calendar`);
    const legacyBody = await parseResponse(getPublicCalendarResponseSchema, legacy);
    expect(legacyBody.calendar.entries.every((entry) => !("resultOrigin" in entry))).toBe(true);

    const response = await anonymous(`/${competitionId}/calendar?include=origin`);
    expect(response.status).toBe(200);
    await expectMatchesOpenApi(response.clone(), "get", `${PUBLIC_PATH}/calendar`);
    const raw = await response.clone().text();
    const body = await parseResponse(getPublicCalendarResponseSchema, response);
    expect(
      body.calendar.entries.map((entry) => [entry.status, entry.resultOrigin, entry.score]),
    ).toContainEqual(["official", "walkover", [{ homeGoals: 3, awayGoals: 0 }]]);
    expect(
      body.calendar.entries
        .filter((entry) => entry.status !== "official")
        .every((entry) => entry.resultOrigin === null),
    ).toBe(true);
    for (const secret of [
      "official-result-secret-id",
      "approver-secret-actor",
      "administrativeDecision",
      "winningTeamId",
      firstEncounter.home.teamId,
    ]) {
      expect(raw).not.toContain(secret);
    }
  });

  it("serves an empty table before any result and the official table after projection", async () => {
    const ctx = await setup({ publish: true });
    const { anonymous, modules, organizationId, competitionId } = ctx;
    const empty = await anonymous(`/${competitionId}/standings`);
    expect(empty.status).toBe(200);
    await expectMatchesOpenApi(empty.clone(), "get", `${PUBLIC_PATH}/standings`);
    expect(await empty.json()).toEqual({
      standings: { rows: [], swiss: null, qualifyingSpots: null, updatedAt: null },
    });
    const emptyTables = await anonymous(`/${competitionId}/standings?include=tables`);
    await expectMatchesOpenApi(emptyTables.clone(), "get", `${PUBLIC_PATH}/standings`);
    expect(
      (await parseResponse(getPublicStandingsResponseSchema, emptyTables)).standings.tables,
    ).toEqual([]);

    const plans = await modules.scheduling.fixturePlans.listActive(
      asOrganizationId(organizationId),
      asCompetitionId(competitionId),
    );
    const teamIds = [
      ...new Set(
        plans
          .flatMap((plan) => plan.stages)
          .flatMap((stage) => stage.rounds)
          .flatMap((round) => round.encounters)
          .flatMap((encounter) => [encounter.home, encounter.away])
          .flatMap((slot): TeamId[] => (slot.kind === "team" ? [slot.teamId] : [])),
      ),
    ];
    expect(teamIds).toHaveLength(3);
    await modules.statistics.ports.standings.upsert({
      competitionId: asCompetitionId(competitionId),
      organizationId: asOrganizationId(organizationId),
      formulaVersion: COMPETITION_STANDING_FORMULA_VERSION,
      tables: [
        competitionWideStandingTable(
          teamIds.map((teamId, index) => ({
            position: index + 1,
            teamId,
            played: 2,
            wins: 2 - index,
            draws: 0,
            losses: index,
            goalsFor: 4 - index,
            goalsAgainst: index,
            goalDifference: 4 - 2 * index,
            points: 6 - 3 * index,
            form: index === 0 ? ["win", "win"] : ["loss", "win"],
          })),
        ),
      ],
      sourceRevisionMax: 42,
      updatedAt: new Date("2026-09-08T20:00:00.000Z"),
    });

    const response = await anonymous(`/${competitionId}/standings`);

    expect(response.status).toBe(200);
    const raw = await response.clone().text();
    // A client released before #359 validates `standings` strictly and must keep reading it.
    expect(legacyPublicStandingsSchema.safeParse(await response.clone().json()).success).toBe(true);
    const body = await parseResponse(getPublicStandingsResponseSchema, response);
    const withTables = await parseResponse(
      getPublicStandingsResponseSchema,
      await anonymous(`/${competitionId}/standings?include=tables`),
    );
    expect(withTables.standings.tables.map((table) => table.rows.length)).toEqual([3]);
    expect(withTables.standings.tables[0]?.graphic).toBeUndefined();
    const optIn = await anonymous(`/${competitionId}/standings?include=tables,deductions,graphics`);
    expect(optIn.headers.get("cache-control")).toBe("no-store");
    await expectMatchesOpenApi(optIn.clone(), "get", `${PUBLIC_PATH}/standings`);
    const { standings } = await parseResponse(getPublicStandingsResponseSchema, optIn);
    const graphic = standings.tables[0]!.graphic!;
    expect(standings.tables[0]!.tableRef).toBe(graphic.ref);
    const disabled = await parseResponse(
      getPublicStandingsResponseSchema,
      await ctx
        .withoutGraphics()
        .anonymous(`/${competitionId}/standings?include=tables,deductions,graphics`),
    );
    expect(disabled.standings.tables[0]?.tableRef).toBe(graphic.ref);
    expect(disabled.standings.tables[0]?.graphic).toBeUndefined();
    expect(graphic.versions).toHaveLength(1);
    expect(graphic.url).toContain(`/${ctx.slug}/${competitionId}/standings#table-${graphic.ref}`);
    const client = createFutrobClient({
      baseUrl: "https://api.test/v1",
      fetchImpl: async (input, init) => ctx.app.request(String(input), init),
    }).publicPortal;
    const address = { organizationSlug: ctx.slug, competitionKey: competitionId };
    expect(
      (await client.getStandings(address, { includeGraphics: true })).standings.tables[0]?.graphic,
    ).toEqual(graphic);
    const path = `/${competitionId}/standings/${graphic.ref}`;
    const v = graphic.versions[0]!;
    const image = graphicUrl(path, v);
    const png = await anonymous(image);
    expect(png.status).toBe(200);
    expect(png.headers.get("cache-control")).toBe("no-store");
    const file = await client.getStandingsGraphic(address, graphic.ref, {
      format: "feed",
      locale: "es",
      v,
    });
    expect(Buffer.from(await png.arrayBuffer()).equals(file)).toBe(true);
    for (const url of [
      graphicUrl(path, "0".repeat(64)),
      graphicUrl(`/${competitionId}/standings/${"x".repeat(22)}`, v),
    ]) {
      expect((await anonymous(url)).status).toBe(404);
    }
    // An updated badge changes the PNG revision even with the same table and timestamp.
    const connections = modules.teams.externalClubConnections;
    const teamId = teamIds[1]!;
    await connections.upsert({
      teamId,
      providerKey: "ea-clubs",
      gameEdition: "fc26",
      platform: "common-gen5",
      externalClubId: "standings-club",
      externalClubName: "Club",
    });
    const club = (
      await modules.teams.externalClubCrests.listDueForCrestCheck({
        providerKeys: ["ea-clubs"],
        checkedBefore: new Date("2026-12-13T00:00:00Z"),
        limit: 5,
      })
    ).find((item) => item.teamId === teamId)!;
    await modules.teams.externalClubCrests.recordCrestCheck({
      club,
      answer: { kind: "answered", crestAssetId: "111" },
      checkedAt: new Date("2026-12-13T01:00:00Z"),
    });
    const refreshed = await client.getStandings(address, { includeGraphics: true });
    const next = refreshed.standings.tables[0]!.graphic!;
    expect(next.ref).toBe(graphic.ref);
    expect(next.versions[0]).not.toBe(v);
    expect(JSON.stringify(refreshed)).not.toMatch(/crestUrl|easports|standings-club/);
    const batch = await client.getStandings(address, {
      includeGraphics: true,
      includeCrests: true,
    });
    const badges = batch.standings.tables[0]?.graphic?.crestUrls;
    expect(badges).toHaveLength(3);
    expect(badges?.filter(Boolean)).toEqual([expect.stringContaining("111.png")]);
    expect(JSON.stringify(batch)).not.toContain("standings-club");
    expect((await anonymous(image)).status).toBe(404);
    const currentImage = graphicUrl(path, next.versions[0]!);
    expect((await anonymous(currentImage)).status).toBe(200);
    // A foreign tenant cannot overwrite this organization's standings snapshot.
    await modules.statistics.ports.standings.upsert({
      organizationId: asOrganizationId("another-organization"),
      competitionId: asCompetitionId(competitionId),
      tables: [],
      sourceRevisionMax: 43,
      formulaVersion: COMPETITION_STANDING_FORMULA_VERSION,
      updatedAt: new Date("2026-09-09T20:00:00.000Z"),
    });
    expect((await anonymous(currentImage)).status).toBe(200);
    // If only another organization's snapshot exists, the standings graphic is denied (404).
    await modules.statistics.ports.standings.deleteByCompetition(
      asCompetitionId(competitionId),
      asOrganizationId(ctx.organizationId),
    );
    await modules.statistics.ports.standings.upsert({
      organizationId: asOrganizationId("another-organization"),
      competitionId: asCompetitionId(competitionId),
      tables: [],
      sourceRevisionMax: 43,
      formulaVersion: COMPETITION_STANDING_FORMULA_VERSION,
      updatedAt: new Date("2026-09-09T20:00:00.000Z"),
    });
    const denied = await anonymous(currentImage);
    expect(denied.status).toBe(404);
    expect(denied.headers.get("cache-control")).toBe("no-store");
    expect(body.standings.updatedAt).toBe("2026-09-08T20:00:00.000Z");
    expect(body.standings.rows.map((row) => row.position)).toEqual([1, 2, 3]);
    expect(body.standings.rows.map((row) => row.points)).toEqual([6, 3, 0]);
    expect(body.standings.rows.map((row) => row.form)).toEqual([
      ["win", "win"],
      ["loss", "win"],
      ["loss", "win"],
    ]);
    for (const row of body.standings.rows) {
      expect(Object.keys(row).sort()).toEqual([
        "draws",
        "form",
        "goalDifference",
        "goalsAgainst",
        "goalsFor",
        "losses",
        "played",
        "points",
        "position",
        "teamName",
        "wins",
      ]);
    }
    for (const secret of [
      ...teamIds,
      organizationId,
      competitionId,
      "organizationId",
      "teamId",
      "playerProfileId",
      "formulaVersion",
      "sourceRevisionMax",
    ]) {
      expect(raw).not.toContain(secret);
    }
  });

  it("treats a snapshot stored under another organization as absent", async () => {
    const { anonymous, modules, competitionId } = await setup({ publish: true });
    await modules.statistics.ports.standings.upsert({
      competitionId: asCompetitionId(competitionId),
      organizationId: asOrganizationId("another-organization"),
      formulaVersion: COMPETITION_STANDING_FORMULA_VERSION,
      tables: [
        competitionWideStandingTable([
          {
            position: 1,
            teamId: asTeamId("foreign-team"),
            played: 1,
            wins: 1,
            draws: 0,
            losses: 0,
            goalsFor: 1,
            goalsAgainst: 0,
            goalDifference: 1,
            points: 3,
            form: ["win"],
          },
        ]),
      ],
      sourceRevisionMax: 1,
      updatedAt: new Date("2026-09-08T20:00:00.000Z"),
    });

    const response = await anonymous(`/${competitionId}/standings`);

    expect(await response.json()).toEqual({
      standings: { rows: [], swiss: null, qualifyingSpots: null, updatedAt: null },
    });
  });

  it("answers 404 when the competition is shown under another or an unknown organization", async () => {
    const { app, modules, slug, competitionId } = await setup({ publish: true });
    await modules.organizations.repositories.organizations.create({
      id: asOrganizationId("organization-other"),
      name: "Otra Liga",
      normalizedName: "otra liga",
      slug: parseOrganizationSlug("otra-liga")!,
      timeZone: "America/Lima",
      logo: { kind: "monogram" },
      createdAt: new Date("2026-09-01T00:00:00.000Z"),
      createdByActorId: asActorId(ORGANIZER),
    });

    const own = await app.request(`/v1/public/organizations/${slug}/competitions/${competitionId}`);
    expect(own.status).toBe(200);
    for (const organizationSlug of ["otra-liga", "no-such-organization"]) {
      for (const suffix of PUBLIC_SUFFIXES) {
        const response = await app.request(
          `/v1/public/organizations/${organizationSlug}/competitions/${competitionId}${suffix}`,
        );
        expect({ organizationSlug, suffix, status: response.status }).toEqual({
          organizationSlug,
          suffix,
          status: 404,
        });
        expect(await response.text()).not.toContain("Copa Barranco");
      }
    }
  });

  it("lists approved teams by name and the public rules without workflow settings", async () => {
    const { anonymous, competitionId } = await setup({ publish: true });

    const teams = await anonymous(`/${competitionId}/teams`);
    expect(teams.status).toBe(200);
    await expectMatchesOpenApi(teams, "get", `${PUBLIC_PATH}/teams`);
    expect(teams.headers.get("cache-control")).toBe(PUBLIC_READ_CACHE_CONTROL);
    expect(await parseResponse(getPublicTeamsResponseSchema, teams)).toEqual({
      teams: [{ name: "Barranco FC" }, { name: "Miraflores CF" }, { name: "Surquillo United" }],
    });

    const response = await anonymous(`/${competitionId}/rules`);
    expect(response.status).toBe(200);
    await expectMatchesOpenApi(response, "get", `${PUBLIC_PATH}/rules`);
    const raw = await response.clone().text();
    expect(await parseResponse(getPublicRulesResponseSchema, response)).toEqual({
      rules: {
        format: "league",
        teams: expect.objectContaining({ min: expect.any(Number) }),
        stages: [
          {
            stage: "regular",
            winPoints: 3,
            drawPoints: 1,
            lossPoints: 0,
            officialMatchesPerEncounter: 1,
            resolutionMode: "independent_matches",
            rescheduling: { allowed: true, maxPerTeam: 2, minimumNoticeHours: 12 },
          },
        ],
        maxRosterSize: 16,
      },
    });
    for (const secret of ["rescheduleRequires", "rescheduleProposalExpiryHours", "version"]) {
      expect(raw).not.toContain(secret);
    }
  });

  it("revalidates a public read with 304 only while the publication gate still lets it through (#407)", async () => {
    const { anonymous, app, modules, organizationId, competitionId, privateRequest, base, slug } =
      await setup({ publish: true });
    const path = `/v1/public/organizations/${slug}/competitions/${competitionId}`;
    const full = await app.request(path);
    const etag = full.headers.get("etag");
    expect(full.status).toBe(200);
    expect(etag).toMatch(/^W\/"[\w-]{22}"$/);
    expect(full.headers.get("cache-control")).toBe(PUBLIC_READ_CACHE_CONTROL);

    const revalidated = await app.request(path, { headers: { "If-None-Match": etag ?? "" } });
    expect(revalidated.status).toBe(304);
    expect(await revalidated.text()).toBe("");
    expect(revalidated.headers.get("etag")).toBe(etag);
    expect(revalidated.headers.get("cache-control")).toBe(PUBLIC_READ_CACHE_CONTROL);
    expect(revalidated.headers.get("content-type")).toBeNull();

    // A browser on an allowed origin revalidates too: the 304 keeps the CORS grant of the 200.
    const origin = { Origin: "http://localhost:3000" };
    const crossOrigin = await app.request(path, { headers: origin });
    expect(crossOrigin.headers.get("access-control-allow-origin")).toBe(origin.Origin);
    const crossRevalidated = await app.request(path, {
      headers: { ...origin, "If-None-Match": crossOrigin.headers.get("etag") ?? "" },
    });
    expect(crossRevalidated.status).toBe(304);
    expect(await crossRevalidated.text()).toBe("");
    expect(crossRevalidated.headers.get("access-control-allow-origin")).toBe(origin.Origin);
    expect(crossRevalidated.headers.get("access-control-expose-headers")).toContain("ETag");

    // A visible change (paused) is a new representation, whatever the stored revisions say.
    expect((await privateRequest(`${base}/pause`, { method: "POST" })).status).toBe(200);
    const changed = await app.request(path, { headers: { "If-None-Match": etag ?? "" } });
    expect(changed.status).toBe(200);
    expect(changed.headers.get("etag")).not.toBe(etag);
    expect(await changed.text()).toContain('"status":"paused"');

    // Withdrawn from the portal: the old validator gets the same 404 as anybody else.
    const stored = await modules.competitions.repository.findById(
      asOrganizationId(organizationId),
      asCompetitionId(competitionId),
    );
    if (!stored) throw new Error("competition fixture missing");
    await modules.competitions.repository.changeStatus(
      { ...stored, competition: { ...stored.competition, status: "archived" } },
      "paused",
    );
    const withdrawn = await anonymous(`/${competitionId}`);
    const gone = await app.request(path, {
      headers: { "If-None-Match": changed.headers.get("etag") ?? "" },
    });
    expect(withdrawn.status).toBe(404);
    expect(gone.status).toBe(404);
    expect(gone.headers.get("etag")).toBeNull();
    expect(gone.headers.get("cache-control")).toBe("no-store");
  });

  it("gives no validator to share reads that nobody may store (#407)", async () => {
    const { anonymous, competitionId } = await setup({ publish: true });
    const share = await anonymous(`/${competitionId}/calendar?include=share`);
    expect(share.status).toBe(200);
    expect(share.headers.get("cache-control")).toBe("no-store");
    expect(share.headers.get("etag")).toBeNull();
  });

  it("answers no bracket for a league and draws a knockout by team names", async () => {
    const league = await setup({ publish: true });
    const none = await league.anonymous(`/${league.competitionId}/bracket`);
    expect(none.status).toBe(200);
    await expectMatchesOpenApi(none, "get", `${PUBLIC_PATH}/bracket`);
    expect(await none.json()).toEqual({ bracket: null });

    const knockout = await setup({ publish: true, format: "knockout" });
    const response = await knockout.anonymous(`/${knockout.competitionId}/bracket`);
    expect(response.status).toBe(200);
    await expectMatchesOpenApi(response, "get", `${PUBLIC_PATH}/bracket`);
    const raw = await response.clone().text();
    const body = await parseResponse(getPublicBracketResponseSchema, response);
    const sides = (body.bracket?.stages ?? [])
      .flatMap((stage) => stage.rounds)
      .flatMap((round) => round.encounters)
      .flatMap((encounter) => [encounter.home, encounter.away]);
    expect(
      sides
        .filter((side) => side.kind === "team")
        .map((side) => side.name)
        .sort(),
    ).toEqual(expect.arrayContaining(["Barranco FC"]));
    const plans = await knockout.modules.scheduling.fixturePlans.listActive(
      asOrganizationId(knockout.organizationId),
      asCompetitionId(knockout.competitionId),
    );
    const encounterIds = plans
      .flatMap((plan) => plan.stages)
      .flatMap((stage) => stage.rounds)
      .flatMap((round) => [round.id, ...round.encounters.map((encounter) => encounter.id)]);
    for (const secret of [
      ...encounterIds,
      plans[0]?.id ?? "missing-plan",
      knockout.organizationId,
      knockout.competitionId,
      "teamId",
      "encounterId",
    ]) {
      expect(raw).not.toContain(secret);
    }
  });

  it("names ranked players by their roster game account, never by profile id", async () => {
    const { anonymous, modules, organizationId, competitionId } = await setup({ publish: true });
    const empty = await anonymous(`/${competitionId}/rankings/scorer`);
    expect(empty.status).toBe(200);
    await expectMatchesOpenApi(empty, "get", `${PUBLIC_PATH}/rankings/{kind}`);
    expect(await empty.json()).toEqual({
      ranking: { kind: "scorer", rows: [], updatedAt: null },
    });

    const plans = await modules.scheduling.fixturePlans.listActive(
      asOrganizationId(organizationId),
      asCompetitionId(competitionId),
    );
    const encounter = plans[0]?.stages[0]?.rounds[0]?.encounters[0];
    const teamId = encounter?.home.kind === "team" ? encounter.home.teamId : null;
    if (!teamId) throw new Error("fixture without a team");
    await modules.teams.repositories.accounts.saveIfAbsent({
      id: "game-account-secret-id",
      playerProfileId: "player-profile-secret",
      identifier: "AnaGol_10",
      normalizedIdentifier: "anagol_10",
      providerExternalPlayerId: "ea-provider-player-secret",
      platform: "playstation",
      gameEdition: "fc26",
      createdAt: new Date("2026-09-01T00:00:00.000Z"),
    });
    await modules.teams.repositories.rosters.add({
      id: "roster-membership-secret",
      organizationId: asOrganizationId(organizationId),
      competitionId: asCompetitionId(competitionId),
      teamId,
      playerProfileId: "player-profile-secret",
      gameAccountId: "game-account-secret-id",
      role: "player",
      createdAt: new Date("2026-09-01T00:00:00.000Z"),
    });
    await modules.statistics.ports.rankings.replaceForCompetition(
      asCompetitionId(competitionId),
      asOrganizationId(organizationId),
      [
        {
          competitionId: asCompetitionId(competitionId),
          organizationId: asOrganizationId(organizationId),
          kind: "scorer",
          formulaVersion: RANKING_FORMULA_VERSION,
          eligibility: { minimumMatches: 1, minimumTeamMinutesRatio: 0 },
          rows: [
            {
              position: 1,
              playerProfileId: "player-profile-secret",
              teamId,
              value: 4,
              matchesPlayed: 2,
              minutes: 180,
            },
            {
              position: 2,
              playerProfileId: "player-without-roster",
              teamId,
              value: 1,
              matchesPlayed: 2,
              minutes: 180,
            },
          ],
          sourceRevisionMax: 7,
          updatedAt: new Date("2026-09-08T20:00:00.000Z"),
        },
      ],
    );

    const response = await anonymous(`/${competitionId}/rankings/scorer`);
    const raw = await response.clone().text();
    const body = await parseResponse(getPublicRankingResponseSchema, response);
    expect(body.ranking.updatedAt).toBe("2026-09-08T20:00:00.000Z");
    expect(body.ranking.rows).toEqual([
      {
        position: 1,
        playerName: "AnaGol_10",
        teamName: expect.any(String),
        value: 4,
        matchesPlayed: 2,
      },
    ]);
    for (const secret of [
      "player-profile-secret",
      "player-without-roster",
      "game-account-secret-id",
      "ea-provider-player-secret",
      "roster-membership-secret",
      teamId,
      "formulaVersion",
      "sourceRevisionMax",
      "minutes",
    ]) {
      expect(raw).not.toContain(secret);
    }

    const unknownKind = await anonymous(`/${competitionId}/rankings/owngoals`);
    expect(unknownKind.status).toBe(400);
  });

  it("keeps the private statistics and competition routes behind service auth", async () => {
    const { app, organizationId, competitionId } = await setup({ publish: true });
    const base = `/v1/organizations/${organizationId}/competitions/${competitionId}`;

    for (const path of [
      `${base}/standings`,
      `${base}/rankings`,
      `${base}/team-statistics`,
      `${base}/team-performance-ranking`,
      `${base}/participants`,
      base,
      "/v1/competitions/explore",
      `/v1/competitions/explore/${competitionId}`,
    ]) {
      const response = await app.request(path);
      expect({ path, status: response.status }).toEqual({ path, status: 401 });
    }
  });

  it("does not turn the public router into a way around authorization on private paths", async () => {
    const { app, slug, organizationId, competitionId } = await setup({ publish: true });

    // A stranger with valid service auth is still refused the private table.
    const outsider = await app.request(
      `/v1/organizations/${organizationId}/competitions/${competitionId}/standings`,
      { headers: serviceHeaders("actor-outsider") },
    );
    expect(outsider.status).toBe(403);

    // Credentials are ignored, not required, on public paths.
    const withCredentials = await app.request(
      `/v1/public/organizations/${slug}/competitions/${competitionId}`,
      { headers: serviceHeaders("actor-outsider") },
    );
    expect(withCredentials.status).toBe(200);
  });
});

type Setup = Awaited<ReturnType<typeof setup>>;

/** Encounters of the active fixture with two known teams, in round order. */
async function pairedEncounters({ modules, organizationId, competitionId }: Setup) {
  const plans = await modules.scheduling.fixturePlans.listActive(
    asOrganizationId(organizationId),
    asCompetitionId(competitionId),
  );
  return plans
    .flatMap((plan) => plan.stages)
    .flatMap((stage) => stage.rounds)
    .flatMap((round) => round.encounters)
    .flatMap((encounter) =>
      encounter.home.kind === "team" && encounter.away.kind === "team"
        ? [{ encounter, home: encounter.home.teamId, away: encounter.away.teamId }]
        : [],
    );
}

async function approve(
  { modules, organizationId, competitionId }: Setup,
  encounter: FixtureEncounter,
  sides: { readonly home: TeamId; readonly away: TeamId },
  goals: readonly [home: number, away: number],
) {
  await modules.results.results.append({
    id: `official-result-secret-${encounter.id}`,
    encounterId: encounter.id,
    organizationId: asOrganizationId(organizationId),
    competitionId: asCompetitionId(competitionId),
    revision: 1,
    status: "approved",
    approvedAt: new Date("2026-09-02T00:00:00Z"),
    approvedBy: asActorId("approver-secret-actor"),
    slots: [
      {
        officialSlot: 1,
        providerMatchRef: { providerKey: "ea-clubs", externalId: EXTERNAL_MATCH_ID },
        homeExternalClubId: EXTERNAL_CLUB_ID,
        awayExternalClubId: "ea-club-other",
        homeTeamId: sides.home,
        awayTeamId: sides.away,
        homeGoals: goals[0],
        awayGoals: goals[1],
        occurredAt: new Date("2026-09-01T02:00:00Z"),
        gameEdition: "fc26",
        platform: "playstation",
        players: [],
      },
    ],
  });
  // Approval projects its result in the same transaction (ADR-0016).
  const projected = await modules.statistics.useCases.projectOfficialResult.execute({
    officialResultId: `official-result-secret-${encounter.id}`,
  });
  if (projected.isErr()) throw projected.error;
}

async function resultLink(ctx: Setup) {
  const response = await ctx.anonymous(`/${ctx.competitionId}/calendar?include=origin,share`);
  expect(response.headers.get("cache-control")).toBe("no-store");
  await expectMatchesOpenApi(response.clone(), "get", `${PUBLIC_PATH}/calendar`);
  const { calendar } = await parseResponse(getPublicCalendarResponseSchema, response);
  const refs = calendar.entries.flatMap((entry) => (entry.resultRef ? [entry.resultRef] : []));
  expect(refs).toHaveLength(1);
  return `/${ctx.competitionId}/results/${refs[0]}`;
}

const graphicUrl = (path: string, version: string, format = "feed") =>
  `${path}/graphic?format=${format}&locale=es&v=${version}`;

async function graphicRefs(ctx: Setup) {
  const response = await ctx.anonymous(`/${ctx.competitionId}/calendar?include=origin,graphics`);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  await expectMatchesOpenApi(response.clone(), "get", `${PUBLIC_PATH}/calendar`);
  const { calendar } = await parseResponse(getPublicCalendarResponseSchema, response);
  expect(calendar.entries.some((entry) => entry.status === "official")).toBe(true);
  return calendar.entries.flatMap((entry) => (entry.resultRef ? [entry.resultRef] : []));
}

const rescheduled = (plans: readonly FixturePlan[], scheduledStartAt: Date) =>
  plans.map((plan) => ({
    ...plan,
    stages: plan.stages.map((stage) => ({
      ...stage,
      rounds: stage.rounds.map((round) => ({
        ...round,
        encounters: round.encounters.map((entry) => ({ ...entry, scheduledStartAt })),
      })),
    })),
  }));

describe("public fixture distribution", () => {
  const before = new Date("2026-08-30T00:00:00Z");
  async function fixtures(ctx: Setup) {
    const response = await ctx.anonymous(
      `/${ctx.competitionId}/calendar?include=origin,graphics,fixtures`,
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    const { calendar } = await parseResponse(getPublicCalendarResponseSchema, response);
    return calendar.entries.flatMap((e) => (e.fixtureRef ? [e.fixtureRef] : []));
  }
  it("keeps the existing calendar contract and withdraws even a cached fixture at kickoff", async () => {
    let now = before;
    const ctx = await setup({ publish: true, clock: { now: () => now } });
    const [ref] = await fixtures(ctx);
    expect(ref).toHaveLength(22);
    const readRounds = async (client: Pick<Setup, "anonymous">) =>
      (
        await parseResponse(
          getPublicCalendarResponseSchema,
          await client.anonymous(`/${ctx.competitionId}/calendar?include=origin,graphics`),
        )
      ).calendar.entries;
    const rounds = await readRounds(ctx);
    expect(rounds[0]?.roundRef).toHaveLength(22);
    expect(rounds[0]?.stageKind).toBe("league");
    expect((await readRounds(ctx.withoutGraphics()))[0]?.roundRef).toBe(rounds[0]?.roundRef);
    const old = await ctx.anonymous(`/${ctx.competitionId}/calendar?include=origin,graphics`);
    expect(await old.text()).not.toContain("fixtureRef");
    const path = `/${ctx.competitionId}/fixtures/${ref}`;
    const response = await ctx.anonymous(path);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expectMatchesOpenApi(response.clone(), "get", `${PUBLIC_PATH}/fixtures/{fixtureRef}`);
    const { fixture } = await parseResponse(getPublicFixtureResponseSchema, response);
    expect(fixture).toMatchObject({
      ref,
      timeZone: "America/Lima",
      url: `${WEB_BASE_URL}/${ctx.slug}/${ctx.competitionId}/calendar`,
    });
    expect(fixture).not.toHaveProperty("score");
    expect((await ctx.anonymous(path.replace(ctx.competitionId, "another"))).status).toBe(404);
    expect((await ctx.anonymous(path.replace("/fixtures/", "/results/"))).status).toBe(404);
    const image = graphicUrl(path, fixture.version);
    expect((await ctx.anonymous(graphicUrl(path, fixture.version, "social"))).status).toBe(400);
    expect((await ctx.anonymous(graphicUrl(path, "0".repeat(64)))).status).toBe(404);
    const png = await ctx.anonymous(image);
    expect(png.status).toBe(200);
    expect(png.headers.get("content-type")).toBe("image/png");
    const client = createFutrobClient({
      baseUrl: "https://api.test/v1",
      fetchImpl: async (input, init) => ctx.app.request(String(input), init),
    });
    const address = { organizationSlug: ctx.slug, competitionKey: ctx.competitionId };
    const portal = client.publicPortal;
    expect(
      (await portal.getCalendar(address, { includeGraphics: true, includeFixtures: true })).calendar
        .entries[0]?.fixtureRef,
    ).toBe(fixture.ref);
    expect((await portal.getFixture(address, fixture.ref)).fixture).toEqual(fixture);
    const round = () =>
      portal.getCalendar(address, {
        includeGraphics: true,
        includeFixtures: true,
        roundRef: rounds[0]!.roundRef,
      });
    expect((await round()).graphicVersions?.[fixture.ref]).toBe(fixture.version);
    const downloaded = await portal.getFixtureGraphic(address, fixture.ref, {
      format: "feed",
      locale: "es",
      v: fixture.version,
    });
    expect(Buffer.from(await png.arrayBuffer()).equals(downloaded)).toBe(true);
    now = new Date(fixture.scheduledStartAt);
    expect((await round()).graphicVersions?.[fixture.ref]).toBeUndefined();
    expect(await fixtures(ctx)).not.toContain(ref);
    for (const url of [path, image]) {
      const denied = await ctx.anonymous(url);
      expect(denied.status).toBe(404);
      expect(denied.headers.get("cache-control")).toBe("no-store");
    }
  });
  it("invalidates a warmed image on rescheduling without changing the public calendar link", async () => {
    const ctx = await setup({ publish: true, clock: { now: () => before } });
    const [ref] = await fixtures(ctx);
    const path = `/${ctx.competitionId}/fixtures/${ref}`;
    const read = async () =>
      (await parseResponse(getPublicFixtureResponseSchema, await ctx.anonymous(path))).fixture;
    const original = await read();
    const previous = graphicUrl(path, original.version);
    expect((await ctx.anonymous(previous)).status).toBe(200);
    const repo = ctx.modules.scheduling.fixturePlans;
    const plans = await repo.listActive(
      asOrganizationId(ctx.organizationId),
      asCompetitionId(ctx.competitionId),
    );
    const next = new Date("2026-09-22T03:30:00Z");
    vi.spyOn(repo, "listActive").mockResolvedValue(rescheduled(plans, next));
    expect((await ctx.anonymous(previous)).status).toBe(404);
    const updated = await read();
    expect(updated).toMatchObject({ ref, url: original.url, scheduledStartAt: next.toISOString() });
    expect(updated.version).not.toBe(original.version);
    expect((await ctx.anonymous(graphicUrl(path, updated.version))).status).toBe(200);
  });
  it.each(["image", "round"] as const)(
    "rejects the version replaced while a table read holds the old plan (%s check)",
    async (check) => {
      const ctx = await setup({ publish: true, clock: { now: () => before } });
      const [ref] = await fixtures(ctx);
      const path = `/${ctx.competitionId}/fixtures/${ref}`;
      const { fixture } = await parseResponse(
        getPublicFixtureResponseSchema,
        await ctx.anonymous(path),
      );
      const { entries } = (
        await parseResponse(
          getPublicCalendarResponseSchema,
          await ctx.anonymous(`/${ctx.competitionId}/calendar?include=graphics,fixtures`),
        )
      ).calendar;
      const roundRef = entries.find((entry) => entry.fixtureRef === ref)?.roundRef;
      const { modules } = ctx;
      const repo = modules.scheduling.fixturePlans;
      const outdated = await repo.listActive(
        asOrganizationId(ctx.organizationId),
        asCompetitionId(ctx.competitionId),
      );
      const started = deferred();
      const gate = deferred();
      const tables: (Response | Promise<Response>)[] = [];
      const rescheduleDuringTableRead = async () => {
        vi.spyOn(repo, "listActive")
          .mockResolvedValue(rescheduled(outdated, new Date("2026-09-22T03:30:00Z")))
          .mockImplementationOnce(async () => {
            started.resolve();
            await gate.promise;
            return outdated;
          });
        tables.push(ctx.anonymous(`/${ctx.competitionId}/standings`));
        await started.promise;
        // The check asks for the scores right after the plan: by then it joined the table or not.
        const results = modules.results.results;
        const scores = results.listScoresByCompetition.bind(results);
        vi.spyOn(results, "listScoresByCompetition").mockImplementation((...args) => {
          gate.resolve();
          return scores(...args);
        });
      };

      if (check === "image") {
        vi.spyOn(modules.publicPortal.graphics, "get").mockImplementationOnce(async () => {
          await rescheduleDuringTableRead();
          return { png: Buffer.from("png"), fallback: false, cache: "miss" };
        });
        expect((await ctx.anonymous(graphicUrl(path, fixture.version))).status).toBe(404);
      } else {
        await rescheduleDuringTableRead();
        const round = await parseResponse(
          getPublicCalendarResponseSchema,
          await ctx.anonymous(
            `/${ctx.competitionId}/calendar?include=graphics,fixtures&roundRef=${roundRef}`,
          ),
        );
        expect(round.graphicVersions?.[fixture.ref]).toMatch(/^[a-f0-9]{64}$/);
        expect(round.graphicVersions?.[fixture.ref]).not.toBe(fixture.version);
      }
      expect((await Promise.all(tables)).map((table) => table.status)).toEqual([200]);
    },
  );
  it("suppresses fixture references when disabled, approved or unlisted", async () => {
    const options = { publish: true, clock: { now: () => before } };
    const disabled = await setup({ ...options, graphics: false });
    expect(await fixtures(disabled)).toEqual([]);
    expect(
      (await disabled.anonymous(`/${disabled.competitionId}/fixtures/${"x".repeat(22)}`)).status,
    ).toBe(404);
    const ctx = await setup(options);
    const refs = await fixtures(ctx);
    const [first] = await pairedEncounters(ctx);
    if (!first) throw new Error("Missing fixture");
    await approve(ctx, first.encounter, first, [2, 1]);
    const active = await fixtures(ctx);
    expect(active.length).toBe(refs.length - 1);
    const removed = refs.find((ref) => !active.includes(ref));
    expect((await ctx.anonymous(`/${ctx.competitionId}/fixtures/${removed}`)).status).toBe(404);
    await ctx.privateRequest(`${ctx.base}/explore-listing`, {
      method: "PUT",
      body: JSON.stringify({ exploreListing: "unlisted" }),
    });
    expect(await fixtures(ctx)).toEqual([]);
    const denied = await ctx.anonymous(
      `/${ctx.competitionId}/calendar?include=graphics,fixtures&roundRef=${"r".repeat(22)}`,
    );
    expect(denied.status).toBe(404);
    expect(denied.headers.get("cache-control")).toBe("no-store");
    expect((await ctx.anonymous(`/${ctx.competitionId}/fixtures/${active[0]}`)).status).toBe(404);
  });
});

describe("public result distribution", () => {
  it("keeps the public result but denies warmed PNGs when graphics are switched off", async () => {
    const ctx = await setup({ publish: true });
    const [first] = await pairedEncounters(ctx);
    if (!first) throw new Error("missing encounter");
    await approve(ctx, first.encounter, first, [1, 1]);
    const path = await resultLink(ctx);
    const { result } = await parseResponse(
      getPublicResultResponseSchema,
      await ctx.anonymous(path),
    );
    const images = ["feed", "story", "social"].map((format) =>
      graphicUrl(path, result.version, format),
    );
    for (const image of images) {
      expect((await ctx.anonymous(image)).status).toBe(200);
    }

    // Keep the same published competition and renderer cache across the configuration change.
    const disabled = { ...ctx, ...ctx.withoutGraphics() };
    const lookup = vi.spyOn(ctx.modules.publicPortal.graphics, "get");
    expect(await graphicRefs(disabled)).toEqual([]);
    expect(await resultLink(disabled)).toBe(path);
    expect(await (await disabled.anonymous(path + "?include=social")).json()).toEqual({ result });
    for (const image of images) {
      const denied = await disabled.anonymous(image);
      expect(denied.status).toBe(404);
      expect(denied.headers.get("cache-control")).toBe("no-store");
    }
    expect(lookup).not.toHaveBeenCalled();
  });

  it("drops finished work when the competition is unlisted while rendering", async () => {
    const ctx = await setup({ publish: true });
    const [first] = await pairedEncounters(ctx);
    if (!first) throw new Error("missing encounter");
    await approve(ctx, first.encounter, first, [1, 1]);
    const path = await resultLink(ctx);
    const { result } = await parseResponse(
      getPublicResultResponseSchema,
      await ctx.anonymous(path),
    );
    const url = graphicUrl(path, result.version);
    const graphics = ctx.modules.publicPortal.graphics;
    const render = graphics.get.bind(graphics);
    vi.spyOn(graphics, "get").mockImplementationOnce(async (input) => {
      const image = await render(input);
      const change = await ctx.privateRequest(`${ctx.base}/explore-listing`, {
        method: "PUT",
        body: JSON.stringify({ exploreListing: "unlisted" }),
      });
      expect(change.status).toBe(200);
      return image;
    });
    const response = await ctx.anonymous(url);
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect((await ctx.anonymous(url)).status).toBe(404);
    expect(graphics.get).toHaveBeenCalledTimes(1);
  });

  it("keeps the link stable through a correction and withdraws the result after annulment", async () => {
    const ctx = await setup({ publish: true });
    const [first] = await pairedEncounters(ctx);
    if (!first) throw new Error("missing encounter");
    await approve(ctx, first.encounter, first, [3, 1]);
    const { anonymous, competitionId, organizationId, modules } = ctx;
    const path = await resultLink(ctx);
    const response = await anonymous(path);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expectMatchesOpenApi(response.clone(), "get", `${PUBLIC_PATH}/results/{resultRef}`);
    const { result } = await parseResponse(getPublicResultResponseSchema, response);
    expect(result).toEqual({
      ref: path.split("/").at(-1),
      version: expect.stringMatching(/^[a-f0-9]{64}$/),
      url: `${WEB_BASE_URL}/${ctx.slug}${path}`,
      competitionName: "Copa Barranco",
      stageKind: "league",
      roundNumber: 1,
      home: { name: await nameOf(ctx, first.home), crestUrl: null },
      away: { name: await nameOf(ctx, first.away), crestUrl: null },
      score: [{ homeGoals: 3, awayGoals: 1 }],
      resultOrigin: null,
    });
    for (const hidden of [
      organizationId,
      first.home,
      first.away,
      first.encounter.id,
      EXTERNAL_MATCH_ID,
      EXTERNAL_CLUB_ID,
      "approver-secret-actor",
      "revision",
      "actorId",
      "rawPayload",
    ]) {
      expect(JSON.stringify(result)).not.toContain(hidden);
    }
    const graphic = graphicUrl(path, result.version);
    for (const malformed of [
      graphic.replace("feed", "square"),
      graphic.replace("locale=es", "locale=de"),
      graphic.split("&v=")[0]!,
    ]) {
      expect((await anonymous(malformed)).status).toBe(400);
    }
    const png = await anonymous(graphic);
    expect(png.status).toBe(200);
    expect(png.headers.get("content-type")).toBe("image/png");
    expect(png.headers.get("cache-control")).toBe("no-store");
    const originalPng = Buffer.from(await png.arrayBuffer());
    const client = createFutrobClient({
      baseUrl: "https://api.test/v1",
      fetchImpl: async (input, init) => ctx.app.request(String(input), init),
    });
    const ref = { organizationSlug: ctx.slug, competitionKey: competitionId };
    const query = { format: "feed", locale: "es", v: result.version } as const;
    const full = await client.publicPortal.getCalendar(ref, { includeGraphics: true });
    expect(full).not.toHaveProperty("graphicVersions");
    const { entries } = full.calendar;
    const roundRef = entries.find((row) => row.resultRef === result.ref)!.roundRef!;
    const round = () =>
      client.publicPortal.getCalendar(ref, {
        includeGraphics: true,
        includeFixtures: true,
        roundRef,
      });
    const list = vi.spyOn(modules.scheduling.fixturePlans, "listActive");
    const scores = vi.spyOn(modules.results.results, "listScoresByCompetition");
    const rows = await round();
    expect(list).toHaveBeenCalledTimes(1);
    expect(scores).toHaveBeenCalledTimes(1);
    const pathForRound = `/${competitionId}/calendar?include=origin,graphics,fixtures&roundRef=${roundRef}`;
    const responseForRound = await anonymous(pathForRound);
    expect(responseForRound.headers.get("cache-control")).toBe("no-store");
    await expectMatchesOpenApi(responseForRound, "get", `${PUBLIC_PATH}/calendar`);
    expect((await ctx.withoutGraphics().anonymous(pathForRound)).status).toBe(404);
    expect((await anonymous(pathForRound.replace(roundRef, "bad"))).status).toBe(400);
    const unrelated = await client.publicPortal.getCalendar(ref, {
      includeGraphics: true,
      roundRef: "z".repeat(22),
    });
    expect(unrelated.calendar.entries).toEqual([]);
    expect(unrelated.graphicVersions).toEqual({});
    expect(rows.calendar.entries).toHaveLength(
      entries.filter((row) => row.roundRef === roundRef).length,
    );
    expect(rows.graphicVersions?.[result.ref]).toBe(result.version);
    expect(JSON.stringify(rows)).not.toContain("revision");
    expect(await client.publicPortal.getResult(ref, result.ref)).toEqual({ result });
    expect(await client.publicPortal.getResult(ref, result.ref, { includeSocial: true })).toEqual({
      result,
      socialPreview: true,
    });
    const social = await client.publicPortal.getResultGraphic(ref, result.ref, {
      ...query,
      format: "social",
    });
    const landscape = Buffer.from(social);
    expect([landscape.readUInt32BE(16), landscape.readUInt32BE(20)]).toEqual([1200, 630]);
    const viaSdk = await client.publicPortal.getResultGraphic(ref, result.ref, query);
    expect(originalPng.equals(viaSdk)).toBe(true);
    expect(originalPng.equals(Buffer.from(await (await anonymous(graphic)).arrayBuffer()))).toBe(
      true,
    );
    expect((await anonymous(graphic.replace(competitionId, "another"))).status).toBe(404);
    const legacy = await anonymous(`/${competitionId}/calendar?include=origin`);
    expect(await legacy.text()).not.toContain("resultRef");
    const repo = modules.results.results;
    const original = await repo.findLatestByEncounter(first.encounter.id);
    if (!original) throw new Error("missing approval");
    await repo.markVoided(original.id);
    const corrected = await repo.append({
      ...original,
      id: "corrected",
      revision: 2,
      slots: original.slots.map((slot) => ({ ...slot, homeGoals: 2 })),
    });
    expect(await resultLink(ctx)).toBe(path);
    const next = (await parseResponse(getPublicResultResponseSchema, await anonymous(path))).result;
    expect(next.score).toEqual([{ homeGoals: 2, awayGoals: 1 }]);
    expect(next.version).not.toBe(result.version);
    expect((await round()).graphicVersions?.[result.ref]).toBe(next.version);
    expect(next.url).toBe(result.url);
    expect((await anonymous(graphic)).status).toBe(404);
    const oldCard = await anonymous(graphicUrl(path, result.version, "social"));
    expect(oldCard.status).toBe(404);
    expect(oldCard.headers.get("cache-control")).toBe("no-store");
    const cardUrl = graphicUrl(path, next.version, "social");
    const newCard = await anonymous(cardUrl);
    expect(newCard.status).toBe(200);
    expect(landscape.equals(Buffer.from(await newCard.arrayBuffer()))).toBe(false);
    const correctedUrl = graphicUrl(path, next.version);
    const updated = await anonymous(correctedUrl);
    expect(updated.status).toBe(200);
    expect(originalPng.equals(Buffer.from(await updated.arrayBuffer()))).toBe(false);
    await repo.markVoided(corrected.id);
    expect((await round()).graphicVersions?.[result.ref]).toBeUndefined();
    expect((await anonymous(cardUrl)).status).toBe(404);
    expect((await anonymous(correctedUrl)).status).toBe(404);
    expect((await anonymous(path)).status).toBe(404);
    expect(
      await (await anonymous(`/${competitionId}/calendar?include=share`)).text(),
    ).not.toContain("resultRef");
  });

  it("denies unlisted distribution for every viewer and rejects mismatched scopes", async () => {
    const ctx = await setup({ publish: true });
    const [first] = await pairedEncounters(ctx);
    if (!first) throw new Error("missing encounter");
    await approve(ctx, first.encounter, first, [0, 0]);
    const path = await resultLink(ctx);
    expect(await graphicRefs(ctx)).toEqual([path.split("/").at(-1)]);
    const url = `/v1/public/organizations/${ctx.slug}/competitions${path}`;
    const missing = await ctx.app.request(url.replace(ctx.slug, "other-org"));
    expect(missing.status).toBe(404);
    const { requestId: _missingRequest, ...denied } = await parseResponse(apiErrorSchema, missing);
    expect((await ctx.anonymous(path.replace(ctx.competitionId, "another"))).status).toBe(404);
    expect((await ctx.anonymous(`/${ctx.competitionId}/results/${"x".repeat(22)}`)).status).toBe(
      404,
    );
    const unlisted = await ctx.privateRequest(`${ctx.base}/explore-listing`, {
      method: "PUT",
      body: JSON.stringify({ exploreListing: "unlisted" }),
    });
    expect(unlisted.status).toBe(200);
    expect(await graphicRefs(ctx)).toEqual([]);
    expect((await ctx.anonymous(`/${ctx.competitionId}/calendar`)).status).toBe(200);
    expect((await ctx.anonymous(`/${ctx.competitionId}/calendar?include=share`)).status).toBe(404);
    for (const headers of [
      undefined,
      serviceHeaders(ORGANIZER),
      serviceHeaders("unrelated-actor"),
    ]) {
      const response = await ctx.app.request(url, { headers });
      expect(response.status).toBe(404);
      expect(response.headers.get("cache-control")).toBe("no-store");
      const { requestId: _request, ...body } = await parseResponse(apiErrorSchema, response);
      expect(body).toEqual(denied);
    }
  });
});

async function teamRefs(ctx: Setup): Promise<ReadonlyMap<string, string>> {
  const body = await parseResponse(
    getPublicTeamsResponseSchema,
    await ctx.anonymous(`/${ctx.competitionId}/teams?include=refs`),
  );
  return new Map(body.teams.map((team) => [team.name, team.ref ?? "missing"]));
}

const ROW_KEYS = [
  "draws",
  "form",
  "goalDifference",
  "goalsAgainst",
  "goalsFor",
  "losses",
  "played",
  "points",
  "position",
  "teamName",
  "wins",
];

describe("public cover, deductions, organization and team pages (#368)", () => {
  it("serves an uploaded cover by its public address, never by the key that names the organization", async () => {
    const ctx = await setup({ publish: true });
    const { anonymous, app, organizationId, competitionId, slug, base, privateRequest } = ctx;
    const coverKey = `competition-covers/${organizationId}/portada.png`;
    const uploaded = await privateRequest(`${base}/cover`, {
      method: "PUT",
      body: JSON.stringify({ cover: { kind: "upload", key: coverKey } }),
    });
    expect(uploaded.status).toBe(200);

    const response = await anonymous(`/${competitionId}?include=cover`);

    expect(response.status).toBe(200);
    await expectMatchesOpenApi(response.clone(), "get", PUBLIC_PATH);
    const raw = await response.clone().text();
    const body = await parseResponse(getPublicCompetitionResponseSchema, response);
    expect(body.competition.coverPreset).toBeNull();
    expect(body.competition.coverImageUrl).toMatch(
      new RegExp(
        `^https://futrob\\.test/media/public/organizations/${slug}/competitions/${competitionId}/cover\\?v=[0-9a-f]{8}$`,
      ),
    );
    for (const secret of [organizationId, coverKey, "competition-covers"]) {
      expect(raw).not.toContain(secret);
    }

    // Older strict clients do not ask, and keep the portada they know.
    const legacy = await anonymous(`/${competitionId}`);
    expect(
      Object.keys(((await legacy.json()) as { competition: object }).competition).sort(),
    ).toEqual(PORTADA_KEYS);

    // The web Worker, and only it, resolves the public address to the storage key.
    const internalPath = `/v1/internal/public-media/organizations/${slug}/competitions/${competitionId}/cover`;
    const resolved = await app.request(internalPath, { headers: serviceHeaders() });
    expect(resolved.status).toBe(200);
    await expectMatchesOpenApi(
      resolved.clone(),
      "get",
      "/internal/public-media/organizations/{organizationSlug}/competitions/{competitionKey}/cover",
    );
    // The version the public URL carries, so the media route can refuse a replaced image's URL.
    expect(await parseResponse(resolvePublicMediaResponseSchema, resolved)).toEqual({
      key: coverKey,
      version: new URL(body.competition.coverImageUrl ?? "").searchParams.get("v"),
    });
    expect((await app.request(internalPath)).status).toBe(401);
  });

  it("answers a preset cover with null, and gives the media service nothing to stream for it", async () => {
    const { anonymous, app, competitionId, slug } = await setup({ publish: true });

    const body = await parseResponse(
      getPublicCompetitionResponseSchema,
      await anonymous(`/${competitionId}?include=cover`),
    );
    const resolved = await app.request(
      `/v1/internal/public-media/organizations/${slug}/competitions/${competitionId}/cover`,
      { headers: serviceHeaders() },
    );

    expect(body.competition.coverImageUrl).toBeNull();
    expect(body.competition.coverPreset).not.toBeNull();
    expect(resolved.status).toBe(404);
    expect(await resolved.json()).toMatchObject({ code: "public_portal.media_not_found" });
  });

  it("does not resolve the cover or logo of an organization that only has drafts", async () => {
    const { app, organizationId, competitionId, slug, base, privateRequest } = await setup({
      publish: false,
    });
    await privateRequest(`${base}/cover`, {
      method: "PUT",
      body: JSON.stringify({
        cover: { kind: "upload", key: `competition-covers/${organizationId}/portada.png` },
      }),
    });
    const logo = await privateRequest(`/organizations/${organizationId}/logo`, {
      method: "PUT",
      body: JSON.stringify({
        logo: { kind: "upload", key: `organization-logos/${organizationId}/logo.png` },
      }),
    });
    expect(logo.status).toBe(200);

    for (const path of [
      `/organizations/${slug}/competitions/${competitionId}/cover`,
      `/organizations/${slug}/logo`,
      "/organizations/no-such-organization/logo",
    ]) {
      const response = await app.request(`/v1/internal/public-media${path}`, {
        headers: serviceHeaders(),
      });
      expect({ path, status: response.status }).toEqual({ path, status: 404 });
    }
    expect((await app.request(`/v1/public/organizations/${slug}`)).status).toBe(404);
  });

  it("shows net points and the deduction of an active sanction, never the sanction itself", async () => {
    const ctx = await setup({ publish: true });
    const { anonymous, competitionId, base, privateRequest } = ctx;
    const encounters = await pairedEncounters(ctx);
    const sanctioned = encounters[0]?.home;
    if (!sanctioned) throw new Error("fixture has no paired Encounter");
    const played = encounters.filter(
      ({ home, away }) => home === sanctioned || away === sanctioned,
    );
    expect(played).toHaveLength(2);
    for (const { encounter, home, away } of played) {
      await approve(ctx, encounter, { home, away }, home === sanctioned ? [2, 0] : [0, 2]);
    }
    const reason = "Alineación indebida en la fecha secreta";
    const imposed = await privateRequest(`${base}/sanctions`, {
      method: "POST",
      body: JSON.stringify({
        target: { type: "team", teamId: sanctioned },
        type: "points_deduction",
        pointsDeducted: 3,
        reason,
      }),
    });
    expect(imposed.status, await imposed.clone().text()).toBe(201);

    const response = await anonymous(
      `/${competitionId}/standings?include=tables,deductions,team_refs`,
    );

    expect(response.status).toBe(200);
    await expectMatchesOpenApi(response.clone(), "get", `${PUBLIC_PATH}/standings`);
    const raw = await response.clone().text();
    const { standings } = await parseResponse(getPublicStandingsResponseSchema, response);
    const refs = await teamRefs(ctx);
    const rows = standings.tables[0]?.rows ?? [];
    const row = rows.find((item) => item.played === 2 && item.wins === 2);
    expect(row).toMatchObject({ points: 3, pointsDeducted: 3 });
    expect(row?.teamRef).toBe(refs.get(row?.teamName ?? ""));
    expect(standings.rows).toEqual(rows);
    expect(rows.every((item) => typeof item.pointsDeducted === "number")).toBe(true);
    for (const secret of [reason, "reason", "sanction", sanctioned, ctx.organizationId]) {
      expect(raw).not.toContain(secret);
    }

    // Without the opt-ins the rows keep exactly the shape released clients validate.
    const legacy = await anonymous(`/${competitionId}/standings`);
    const legacyJson = await legacy.json();
    expect(legacyPublicStandingsSchema.safeParse(legacyJson).success).toBe(true);
    for (const item of (legacyJson as { standings: { rows: object[] } }).standings.rows) {
      expect(Object.keys(item).sort()).toEqual(ROW_KEYS);
    }
  });

  it("lists only listed public competitions on the organization page, and keeps unlisted ones reachable by link", async () => {
    const ctx = await setup({ publish: true });
    const { app, modules, anonymous, organizationId, competitionId, slug, privateRequest } = ctx;
    const stored = await modules.competitions.repository.findById(
      asOrganizationId(organizationId),
      asCompetitionId(competitionId),
    );
    if (!stored) throw new Error("competition fixture missing");
    for (const [id, name, status, exploreListing] of [
      ["competition-unlisted", "Copa Oculta", "published", "unlisted"],
      ["competition-draft", "Copa Borrador", "draft", "listed"],
    ] as const) {
      await modules.competitions.repository.saveDraft({
        competition: {
          ...stored.competition,
          id: asCompetitionId(id),
          name,
          status,
          exploreListing,
          creationKey: `creation-${id}`,
        },
        rules: { ...stored.rules, competitionId: asCompetitionId(id) },
      });
    }
    const logoKey = `organization-logos/${organizationId}/logo.png`;
    const logo = await privateRequest(`/organizations/${organizationId}/logo`, {
      method: "PUT",
      body: JSON.stringify({ logo: { kind: "upload", key: logoKey } }),
    });
    expect(logo.status).toBe(200);

    const response = await app.request(`/v1/public/organizations/${slug}`);

    expect(response.status).toBe(200);
    await expectMatchesOpenApi(response.clone(), "get", "/public/organizations/{organizationSlug}");
    expect(response.headers.get("cache-control")).toBe(PUBLIC_READ_CACHE_CONTROL);
    const raw = await response.clone().text();
    const body = await parseResponse(getPublicOrganizationResponseSchema, response);
    expect(body.organization).toEqual({
      slug,
      name: "Organizacion Privada SAC",
      logoUrl: expect.stringMatching(
        new RegExp(
          `^https://futrob\\.test/media/public/organizations/${slug}/logo\\?v=[0-9a-f]{8}$`,
        ),
      ),
    });
    expect(body.competitions).toEqual([
      {
        competitionKey: competitionId,
        name: "Copa Barranco",
        status: "published",
        format: "league",
        startsOn: null,
        endsOn: null,
        coverPreset: "cup",
        coverImageUrl: null,
      },
    ]);
    for (const secret of [organizationId, logoKey, "Copa Oculta", "Copa Borrador", ORGANIZER]) {
      expect(raw).not.toContain(secret);
    }

    expect((await anonymous("/competition-unlisted")).status).toBe(200);
    expect((await anonymous("/competition-draft")).status).toBe(404);
    const resolvedLogo = await app.request(`/v1/internal/public-media/organizations/${slug}/logo`, {
      headers: serviceHeaders(),
    });
    await expectMatchesOpenApi(
      resolvedLogo.clone(),
      "get",
      "/internal/public-media/organizations/{organizationSlug}/logo",
    );
    expect(await resolvedLogo.json()).toEqual({
      key: logoKey,
      version: new URL(body.organization.logoUrl ?? "").searchParams.get("v"),
    });
  });

  it("answers 404 for an unknown organization, the same as one that never published", async () => {
    const { app } = await setup({ publish: false });

    const response = await app.request("/v1/public/organizations/no-such-organization");

    expect(response.status).toBe(404);
    await expectMatchesOpenApi(response.clone(), "get", "/public/organizations/{organizationSlug}");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ code: "public_portal.organization_not_found" });
  });

  it("builds a team page from allowlisted fields only, whatever else the team has going on", async () => {
    const providerMatches = new InMemoryProviderMatchRepository();
    await providerMatches.upsertMany([providerMatch("ea-match-unofficial-secret")]);
    const ctx = await setup({ publish: true, providerMatches });
    const { app, modules, anonymous, organizationId, competitionId, privateRequest } = ctx;
    const [first, second] = await pairedEncounters(ctx);
    if (!first || !second) throw new Error("fixture has no paired Encounters");
    const team = first.home;
    await approve(ctx, first.encounter, first, [3, 1]);

    const reschedule = await app.request(
      `/v1/encounters/${second.encounter.id}/schedule-change-requests`,
      {
        method: "POST",
        headers: serviceHeaders(ORGANIZER),
        body: JSON.stringify({
          requestingTeamId: second.home,
          scope: { type: "entire_encounter" },
          proposedWallTime: { year: 2099, month: 1, day: 15, hour: 18, minute: 0, second: 0 },
          reason: "Viaje secreto del equipo",
          idempotencyKey: "public-team-page",
        }),
      },
    );
    expect(reschedule.status, await reschedule.clone().text()).toBe(200);
    const invitation = await privateRequest(`/organizations/${organizationId}/invitations`, {
      method: "POST",
      body: JSON.stringify({ role: "member", email: "ana.secreta@example.com" }),
    });
    expect(invitation.status, await invitation.clone().text()).toBe(201);
    await modules.teams.repositories.accounts.saveIfAbsent({
      id: "game-account-secret-id",
      playerProfileId: "player-profile-secret",
      identifier: "AnaGol_10",
      normalizedIdentifier: "anagol_10",
      providerExternalPlayerId: "ea-provider-player-secret",
      platform: "playstation",
      gameEdition: "fc26",
      createdAt: new Date("2026-09-01T00:00:00.000Z"),
    });
    for (const [playerProfileId, gameAccountId] of [
      ["player-profile-secret", "game-account-secret-id"],
      ["player-without-account", null],
    ] as const) {
      await modules.teams.repositories.rosters.add({
        id: `roster-${playerProfileId}`,
        organizationId: asOrganizationId(organizationId),
        competitionId: asCompetitionId(competitionId),
        teamId: team,
        playerProfileId,
        gameAccountId,
        role: "player",
        createdAt: new Date("2026-09-01T00:00:00.000Z"),
      });
    }
    // The team's connected club, and a crest its roster player sent when linking that club.
    // Even an exact EA crest CDN address names an asset the player chose, so it stays private.
    await modules.teams.repositories.connections.upsert({
      teamId: team,
      providerKey: "ea-clubs",
      externalClubId: "ea-club-crest",
      externalClubName: "Club del Escudo",
      gameEdition: "fc26",
      platform: "playstation",
    });
    await modules.teams.repositories.associations.upsertForPlayerProfile({
      playerProfileId: "player-profile-secret",
      providerKey: "ea-clubs",
      externalClubId: "ea-club-crest",
      externalClubName: "Club del Escudo",
      platform: "playstation",
      gameEdition: "fc26",
      imageUrl: DECLARED_CREST,
      associatedAt: new Date("2026-09-01T00:00:00.000Z"),
    });
    const ref = (await teamRefs(ctx)).get(await nameOf(ctx, team));
    expect(ref).toMatch(/^[A-Za-z0-9_-]{16}$/);

    const response = await anonymous(`/${competitionId}/teams/${ref}`);

    expect(response.status).toBe(200);
    await expectMatchesOpenApi(response.clone(), "get", `${PUBLIC_PATH}/teams/{teamRef}`);
    expect(response.headers.get("cache-control")).toBe(PUBLIC_READ_CACHE_CONTROL);
    const raw = await response.clone().text();
    const body = await parseResponse(getPublicTeamResponseSchema, response);
    expect(Object.keys(body.team).sort()).toEqual([
      "crestUrl",
      "name",
      "ref",
      "results",
      "roster",
      "standings",
    ]);
    expect(body.team.roster).toEqual([{ playerName: "AnaGol_10" }]);
    expect(body.team.crestUrl).toBeNull();
    expect(body.team.results).toEqual([
      expect.objectContaining({ status: "official", score: [{ homeGoals: 3, awayGoals: 1 }] }),
    ]);
    for (const secret of [
      "email",
      "ana.secreta@example.com",
      "l131001.png",
      "actorId",
      "organizationId",
      organizationId,
      "dispute",
      "reason",
      "Viaje secreto del equipo",
      "rawPayload",
      "ea-match-unofficial-secret",
      EXTERNAL_MATCH_ID,
      EXTERNAL_CLUB_ID,
      "player-profile-secret",
      "game-account-secret-id",
      "approver-secret-actor",
      team,
      competitionId,
    ]) {
      expect(raw).not.toContain(secret);
    }
  });

  /**
   * EA /clubs/info as the server sees it: crests by club, an outage (a 500 whose Retry-After
   * stops the client from sleeping between attempts) and a switch that holds every answer open.
   */
  function crestProvider() {
    let onAsked = () => {};
    const ea = {
      crests: new Map<string, string>(),
      failing: false,
      /** While set, EA answers with the crest it had when asked, once this settles. */
      held: null as Promise<void> | null,
      asked: [] as string[],
      waitUntilAsked: () =>
        new Promise<void>((resolve) => {
          onAsked = resolve;
        }),
    };
    const fetcher: typeof fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.origin !== "https://provider.invalid" || url.pathname !== "/clubs/info") {
        return stubFetch(input, init);
      }
      const clubId = url.searchParams.get("clubIds") ?? "";
      ea.asked.push(clubId);
      const crestAssetId = ea.crests.get(clubId);
      onAsked();
      if (ea.held) await ea.held;
      if (ea.failing) {
        return new Response("unavailable", { status: 500, headers: { "retry-after": "120" } });
      }
      return Response.json({
        [clubId]: {
          name: `Club ${clubId}`,
          clubId,
          ...(crestAssetId ? { customKit: { crestAssetId } } : {}),
        },
      });
    };
    return { ea, fetcher };
  }

  async function crestFixture(fetcher: typeof fetch, clock: { now(): Date }) {
    const ctx = await setup({ publish: true, fetcher, clock });
    const [first] = await pairedEncounters(ctx);
    if (!first) throw new Error("fixture has no paired Encounter");
    const team = first.home;
    const ref = (await teamRefs(ctx)).get(await nameOf(ctx, team));
    const connect = (externalClubId: string, gameEdition = "FC 26") =>
      ctx.privateRequest(`${ctx.base}/teams/${team}/external-club`, {
        method: "PUT",
        body: JSON.stringify({
          providerKey: "ea-clubs",
          externalClubId,
          externalClubName: `Club ${externalClubId}`,
          platform: "common-gen5",
          gameEdition,
        }),
      });
    const crestUrl = async () => {
      const response = await ctx.anonymous(`/${ctx.competitionId}/teams/${ref}`);
      expect(response.status).toBe(200);
      await expectMatchesOpenApi(response.clone(), "get", `${PUBLIC_PATH}/teams/{teamRef}`);
      return (await parseResponse(getPublicTeamResponseSchema, response)).team.crestUrl;
    };
    const runCrestChecks = async () => {
      const response = await ctx.app.request("/v1/internal/teams/external-club-crests/run", {
        method: "POST",
        headers: { Authorization: `Bearer ${INTERNAL_JOB_SECRET}` },
      });
      expect(response.status).toBe(200);
      await expectMatchesOpenApi(
        response.clone(),
        "post",
        "/internal/teams/external-club-crests/run",
      );
      return response.json();
    };
    const connection = () => ctx.modules.teams.externalClubConnections.findByTeam(team);
    return { ctx, team, connect, crestUrl, runCrestChecks, connection };
  }

  const crestOf = (assetId: string) =>
    `https://eafc26.content.easports.com/fc/fltOnlineAssets/26E4D4D6-8DBB-4A9A-BD99-9C47D3AA341D/2026/fcweb/crests/256x256/l${assetId}.png`;
  const checks = (counts: Partial<Record<string, number>> = {}) => ({
    checked: 0,
    verified: 0,
    withoutCrest: 0,
    unavailable: 0,
    discarded: 0,
    ...counts,
  });

  it("versions a shared result when a verified crest appears or is withdrawn", async () => {
    const { ea, fetcher } = crestProvider();
    const { ctx, connect, runCrestChecks } = await crestFixture(fetcher, {
      now: () => new Date("2026-12-10T12:00:00Z"),
    });
    const [first] = await pairedEncounters(ctx);
    if (!first) throw new Error("missing encounter");
    await approve(ctx, first.encounter, first, [2, 0]);
    const link = await resultLink(ctx);
    const read = async () =>
      (await parseResponse(getPublicResultResponseSchema, await ctx.anonymous(link))).result;
    ea.crests.set("10754", "99160122");
    await connect("10754");
    const pending = await read();
    const calendarPath = `/${ctx.competitionId}/calendar?include=graphics`;
    const { calendar } = await parseResponse(
      getPublicCalendarResponseSchema,
      await ctx.anonymous(calendarPath),
    );
    const roundRef = calendar.entries.find((entry) => entry.resultRef === pending.ref)!.roundRef!;
    const roundVersion = async () =>
      (
        await parseResponse(
          getPublicCalendarResponseSchema,
          await ctx.anonymous(calendarPath + "&roundRef=" + roundRef),
        )
      ).graphicVersions?.[pending.ref];
    expect(await roundVersion()).toBe(pending.version);
    expect(pending.home.crestUrl).toBeNull();
    await runCrestChecks();
    const verified = await read();
    expect(verified.home.crestUrl).toBe(crestOf("99160122"));
    expect(verified.version).not.toBe(pending.version);
    expect(await roundVersion()).toBe(verified.version);
    expect((await ctx.anonymous(graphicUrl(link, pending.version))).status).toBe(404);
    await connect("20002");
    expect(await read()).toEqual(pending);
    expect(await roundVersion()).toBe(pending.version);
  });

  it("publishes only the crest EA names for the connected club, through connection, switch and retry (#399)", async () => {
    const { ea, fetcher } = crestProvider();
    let now = new Date("2026-12-10T12:00:00.000Z");
    const { ctx, team, connect, crestUrl, runCrestChecks, connection } = await crestFixture(
      fetcher,
      { now: () => now },
    );

    // Given EA holds every /clubs/info answer open, for a club whose crest is 99160122 in "FC 26"
    ea.crests.set("10754", "99160122");
    let release = () => {};
    ea.held = new Promise<void>((resolve) => {
      release = resolve;
    });
    // When the organizer connects it, the PUT answers once the connection is saved: it never
    // waits on EA, and the crest stays unknown until the Cron runner asks.
    const connected = await connect("10754");
    expect(connected.status).toBe(200);
    expect(await connected.json()).toMatchObject({ externalClubId: "10754" });
    expect(await connection()).toMatchObject({ externalClubId: "10754", crestAssetId: null });
    expect(ea.asked).toEqual([]);
    expect(await crestUrl()).toBeNull();

    // Then the runner asks EA and stores its crest, and the page shows it.
    const run = runCrestChecks();
    release();
    ea.held = null;
    expect(await run).toEqual(checks({ checked: 1, verified: 1 }));
    expect(ea.asked).toEqual(["10754"]);
    expect(await crestUrl()).toBe(crestOf("99160122"));

    // When the team switches club while EA is down, the connection saves without a crest.
    ea.failing = true;
    expect((await connect("20002")).status).toBe(200);
    expect(await crestUrl()).toBeNull();
    expect(await runCrestChecks()).toEqual(checks({ checked: 1, unavailable: 1 }));
    expect(await crestUrl()).toBeNull();
    // A late answer for the previous club cannot bring its crest back, even for the current save.
    const [current] = await ctx.modules.teams.externalClubCrests.listDueForCrestCheck({
      providerKeys: ["ea-clubs"],
      checkedBefore: new Date(now.getTime() + 1),
      limit: 1,
    });
    expect(current).toMatchObject({ teamId: team, externalClubId: "20002" });
    expect(
      await ctx.modules.teams.externalClubCrests.recordCrestCheck({
        club: { ...current!, externalClubId: "10754" },
        answer: { kind: "answered", crestAssetId: "99160122" },
        checkedAt: now,
      }),
    ).toBe(false);
    expect(await crestUrl()).toBeNull();

    // The runner leaves the failed lookup alone until the recheck is due…
    ea.failing = false;
    ea.crests.set("20002", "55501");
    expect(await runCrestChecks()).toEqual(checks());
    // …then stores the new club's crest.
    now = new Date(now.getTime() + 61 * 60 * 1000);
    expect(await runCrestChecks()).toEqual(checks({ checked: 1, verified: 1 }));
    expect(await crestUrl()).toBe(crestOf("55501"));

    // When EA later changes the club's crest, the verified one stays until the club is saved
    // again; that save keeps it on the page and the next run stores EA's current crest.
    ea.crests.set("20002", "77701");
    now = new Date(now.getTime() + 61 * 60 * 1000);
    expect(await runCrestChecks()).toEqual(checks());
    expect((await connect("20002")).status).toBe(200);
    expect(await crestUrl()).toBe(crestOf("55501"));
    expect(await runCrestChecks()).toEqual(checks({ checked: 1, verified: 1 }));
    expect(await crestUrl()).toBe(crestOf("77701"));
  });

  it("checks a club saved again until EA answers for that save (#399)", async () => {
    const { ea, fetcher } = crestProvider();
    let now = new Date("2026-12-10T12:00:00.000Z");
    const { connect, crestUrl, runCrestChecks } = await crestFixture(fetcher, { now: () => now });
    ea.crests.set("10754", "11101");
    expect((await connect("10754")).status).toBe(200);
    expect(await runCrestChecks()).toEqual(checks({ checked: 1, verified: 1 }));

    // Given EA changed the crest and is down when the club is saved again
    ea.crests.set("10754", "22202");
    ea.failing = true;
    expect((await connect("10754")).status).toBe(200);
    // Then the failed lookup keeps the verified crest on the page…
    expect(await runCrestChecks()).toEqual(checks({ checked: 1, unavailable: 1 }));
    expect(await crestUrl()).toBe(crestOf("11101"));
    expect(await runCrestChecks()).toEqual(checks());
    // …and EA is asked again once the recheck is due.
    ea.failing = false;
    now = new Date(now.getTime() + 61 * 60 * 1000);
    expect(await runCrestChecks()).toEqual(checks({ checked: 1, verified: 1 }));
    expect(await crestUrl()).toBe(crestOf("22202"));

    // Given a lookup in flight when the club is saved again and EA's crest changes
    let release = () => {};
    ea.held = new Promise<void>((resolve) => {
      release = resolve;
    });
    expect((await connect("10754")).status).toBe(200);
    const asked = ea.waitUntilAsked();
    const inFlight = runCrestChecks();
    await asked;
    ea.crests.set("10754", "33303");
    expect((await connect("10754")).status).toBe(200);
    release();
    ea.held = null;
    // Then the answer for the earlier save does not count for the later one…
    expect(await inFlight).toEqual(checks({ checked: 1, discarded: 1 }));
    expect(await crestUrl()).toBe(crestOf("22202"));
    // …and the next run asks EA for it.
    expect(await runCrestChecks()).toEqual(checks({ checked: 1, verified: 1 }));
    expect(await crestUrl()).toBe(crestOf("33303"));
  });

  it("does not publish a crest from an expired provider cache entry when EA fails (#399)", async () => {
    const { ea, fetcher } = crestProvider();
    let now = new Date("2026-12-10T12:00:00.000Z");
    const { ctx, connect, crestUrl, runCrestChecks, connection } = await crestFixture(fetcher, {
      now: () => now,
    });
    const clubInfo = () =>
      ctx.privateRequest("/game-data/clubs/10754?platform=common-gen5&gameEdition=fc26");

    // Given the provider cache holds club 10754 with crest 99160122
    ea.crests.set("10754", "99160122");
    expect((await clubInfo()).status).toBe(200);
    expect(await connect("10754", "fc26")).toHaveProperty("status", 200);
    // …and that entry is no longer fresh, only within its stale window, when EA starts failing.
    now = new Date(now.getTime() + 6 * 60 * 1000);
    ea.failing = true;
    const stale = await clubInfo();
    expect(stale.status).toBe(200);
    expect(await stale.json()).toMatchObject({ externalClubId: "10754" });

    // When the runner checks the club, it asks EA itself and keeps the failure.
    expect(await runCrestChecks()).toEqual(checks({ checked: 1, unavailable: 1 }));
    expect(await connection()).toMatchObject({ crestAssetId: null });
    expect(await crestUrl()).toBeNull();

    // Then, once EA recovers and the recheck is due, the crest is verified.
    ea.failing = false;
    now = new Date(now.getTime() + 61 * 60 * 1000);
    expect(await runCrestChecks()).toEqual(checks({ checked: 1, verified: 1 }));
    expect(await crestUrl()).toBe(crestOf("99160122"));
  });

  it("does not let an invalid EA crest id or a club without one reach the public page", async () => {
    const answers = new Map<string, unknown>([
      ["30003", { name: "Club 30003", clubId: "30003", customKit: { crestAssetId: "../l1" } }],
      ["40004", { name: "Club 40004", clubId: "40004", customKit: {} }],
    ]);
    const fetcher: typeof fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname !== "/clubs/info") return stubFetch(input, init);
      const clubId = url.searchParams.get("clubIds") ?? "";
      return Response.json({ [clubId]: answers.get(clubId) });
    };
    const { connect, crestUrl, runCrestChecks, connection } = await crestFixture(fetcher, {
      now: () => new Date("2026-12-10T12:00:00.000Z"),
    });

    for (const externalClubId of ["30003", "40004"]) {
      expect((await connect(externalClubId, "fc26")).status).toBe(200);
      expect(await runCrestChecks()).toEqual(checks({ checked: 1, withoutCrest: 1 }));
      expect(await connection()).toMatchObject({ externalClubId, crestAssetId: null });
      expect(await crestUrl()).toBeNull();
    }
  });

  it("answers 404 for a team reference that names no team of the competition, and for the team id", async () => {
    const ctx = await setup({ publish: true });
    const [first] = await pairedEncounters(ctx);
    if (!first) throw new Error("fixture has no paired Encounter");

    for (const teamRef of ["Zk3pQ9wX1aB2cD4e", first.home]) {
      const response = await ctx.anonymous(`/${ctx.competitionId}/teams/${teamRef}`);
      expect(response.status).toBe(404);
      await expectMatchesOpenApi(response.clone(), "get", `${PUBLIC_PATH}/teams/{teamRef}`);
      expect(await response.json()).toMatchObject({ code: "public_portal.team_not_found" });
    }
    const unpublished = await setup({ publish: false });
    const hidden = await unpublished.anonymous(
      `/${unpublished.competitionId}/teams/Zk3pQ9wX1aB2cD4e`,
    );
    expect(await hidden.json()).toMatchObject({ code: "public_portal.competition_not_found" });
  });

  it("adds team references to the teams list only when asked", async () => {
    const ctx = await setup({ publish: true });

    const refs = await teamRefs(ctx);
    const legacy = await ctx.anonymous(`/${ctx.competitionId}/teams`);

    expect([...refs.keys()].sort()).toEqual(["Barranco FC", "Miraflores CF", "Surquillo United"]);
    expect(new Set(refs.values()).size).toBe(3);
    expect(await legacy.json()).toEqual({
      teams: [{ name: "Barranco FC" }, { name: "Miraflores CF" }, { name: "Surquillo United" }],
    });
  });

  it("includes opt-in progress and champion on competition portada only when requested", async () => {
    const { anonymous, competitionId } = await setup({ publish: true });

    const legacy = await anonymous(`/${competitionId}`);
    expect(legacy.status).toBe(200);
    const legacyJson = (await legacy.json()) as { competition: Record<string, unknown> };
    expect("progress" in legacyJson.competition).toBe(false);
    expect("championName" in legacyJson.competition).toBe(false);

    const enriched = await anonymous(`/${competitionId}?include=progress,champion`);
    expect(enriched.status).toBe(200);
    await expectMatchesOpenApi(enriched.clone(), "get", PUBLIC_PATH);
    expect(enriched.headers.get("cache-control")).toBe(PUBLIC_READ_CACHE_CONTROL);
    const body = await parseResponse(getPublicCompetitionResponseSchema, enriched);
    expect(body.competition.progress).toEqual({
      official: 0,
      total: 3,
      percent: 0,
      completed: false,
    });
    expect(body.competition.championName).toBeNull();
  });

  it("versions the finished champion separately from the ordinary cover and withdraws cached titles", async () => {
    const ctx = await setup({ publish: true });
    const { anonymous, competitionId, base, privateRequest, modules } = ctx;
    const games = await pairedEncounters(ctx);
    const club = games[0]!.home;
    for (const game of games) {
      await approve(ctx, game.encounter, game, game.away === club ? [0, 3] : [3, 0]);
    }
    const path = `/${competitionId}/cover`;
    const read = async () => {
      const r = await anonymous(path + "?include=graphics");
      expect(r.headers.get("cache-control")).toBe("no-store");
      await expectMatchesOpenApi(r.clone(), "get", `${PUBLIC_PATH}/cover`);
      return parseResponse(getPublicCoverResponseSchema, r);
    };
    expect((await read()).championGraphic).toBeUndefined();
    const finished = await privateRequest(base + "/finish", { method: "POST", body: "{}" });
    expect(finished.status).toBe(200);
    expect((await anonymous(path)).headers.get("cache-control")).toBe(PUBLIC_READ_CACHE_CONTROL);
    expect(await (await anonymous(path)).text()).not.toContain("championGraphic");
    const cover = await read();
    const graphic = cover.championGraphic!;
    expect(graphic.champion.name).toBe(cover.standings.rows[0]?.teamName);
    expect(cover.competition.championName).toBe(graphic.champion.name);
    expect(graphic.url).toBe(`${WEB_BASE_URL}/${ctx.slug}/${competitionId}`);
    for (const hidden of [
      club,
      ctx.organizationId,
      "championShare",
      "revision",
      EXTERNAL_MATCH_ID,
      "approver-secret-actor",
    ]) {
      expect(JSON.stringify(cover)).not.toContain(hidden);
    }
    const imagePath = `/${competitionId}/champions/${graphic.ref}`;
    const image = graphicUrl(imagePath, graphic.version);
    expect((await anonymous(graphicUrl(imagePath, "0".repeat(64)))).status).toBe(404);
    expect((await anonymous(image.replace(competitionId, "another"))).status).toBe(404);
    const png = await anonymous(image);
    expect(png.status).toBe(200);
    expect(png.headers.get("cache-control")).toBe("no-store");
    const portal = createFutrobClient({
      baseUrl: "https://api.test/v1",
      fetchImpl: async (input, init) => ctx.app.request(String(input), init),
    }).publicPortal;
    const ref = { organizationSlug: ctx.slug, competitionKey: competitionId };
    expect((await portal.getCover(ref, { includeGraphics: true })).championGraphic).toEqual(
      graphic,
    );
    const bytes = await portal.getChampionGraphic(ref, graphic.ref, {
      format: "feed",
      locale: "es",
      v: graphic.version,
    });
    expect(Buffer.from(await png.arrayBuffer()).equals(bytes)).toBe(true);
    const repository = modules.statistics.ports.standings;
    const snapshot = await repository.findByCompetition(
      asCompetitionId(competitionId),
      asOrganizationId(ctx.organizationId),
    );
    if (!snapshot) throw new Error("missing official table");
    await repository.upsert({
      ...snapshot,
      sourceRevisionMax: snapshot.sourceRevisionMax + 1,
      updatedAt: new Date("2026-12-01T00:00:00Z"),
      tables: snapshot.tables.map((table) => ({
        ...table,
        rows: [...table.rows]
          .reverse()
          .map((row, index) => ({ ...row, position: index + 1, points: 6 - index * 3 })),
      })),
    });
    const next = (await read()).championGraphic!;
    expect(next.ref).not.toBe(graphic.ref);
    expect(next.version).not.toBe(graphic.version);
    expect(next.url).toBe(graphic.url);
    expect((await anonymous(image)).status).toBe(404);
    const current = graphicUrl(`/${competitionId}/champions/${next.ref}`, next.version);
    expect((await anonymous(current)).status).toBe(200);
    await modules.results.results.markVoided("official-result-secret-" + games[0]!.encounter.id);
    expect((await read()).championGraphic).toBeUndefined();
    expect((await anonymous(current)).status).toBe(404);
  });

  it("serves the composite public cover with allowlisted keys and 404 on draft/missing", async () => {
    const { anonymous, organizationId, competitionId } = await setup({ publish: true });

    const response = await anonymous(`/${competitionId}/cover`);
    expect(response.status).toBe(200);
    await expectMatchesOpenApi(response.clone(), "get", `${PUBLIC_PATH}/cover`);
    expect(response.headers.get("cache-control")).toBe(PUBLIC_READ_CACHE_CONTROL);
    expect(response.headers.get("set-cookie")).toBeNull();
    const raw = await response.clone().text();
    const body = await parseResponse(getPublicCoverResponseSchema, response);
    expect(body.competition.name).toBe("Copa Barranco");
    expect(body.competition.progress).toEqual({
      official: 0,
      total: 3,
      percent: 0,
      completed: false,
    });
    expect(body.competition.championName).toBeNull();
    expect(body.calendar.entries.length).toBeGreaterThan(0);
    expect(Object.keys(body.rankings).sort()).toEqual(["assister", "rating", "scorer"]);
    for (const secret of [organizationId, ORGANIZER, "organizationId", "createdByActorId"]) {
      expect(raw).not.toContain(secret);
    }

    const draft = await setup({ publish: false });
    const hidden = await draft.anonymous(`/${draft.competitionId}/cover`);
    expect(hidden.status).toBe(404);
    await expectMatchesOpenApi(hidden.clone(), "get", `${PUBLIC_PATH}/cover`);
    expect(hidden.headers.get("cache-control")).toBe("no-store");
    expect(await hidden.json()).toMatchObject({ code: "public_portal.competition_not_found" });
  });
});

async function nameOf({ modules, organizationId }: Setup, teamId: TeamId): Promise<string> {
  const team = await modules.teams.repositories.teams.findById(
    asOrganizationId(organizationId),
    teamId,
  );
  if (!team) throw new Error("team fixture missing");
  return team.name;
}
