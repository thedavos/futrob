import { createOrganizationCompetitionFixture } from "@/http/organization-competition.fixture.ts";
import {
  apiErrorSchema,
  getPublicCalendarResponseSchema,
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
import {
  asActorId,
  asCompetitionId,
  asOrganizationId,
  asTeamId,
  type TeamId,
} from "@futrob/shared-kernel";
import { parseOrganizationSlug } from "@futrob/organizations";
import type { ProviderMatchRepository } from "@futrob/game-data";
import type { FixtureEncounter } from "@futrob/scheduling";
import {
  COMPETITION_STANDING_FORMULA_VERSION,
  competitionWideStandingTable,
  RANKING_FORMULA_VERSION,
} from "@futrob/statistics";
import { describe, expect, it } from "vite-plus/test";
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
  const app = createApp({
    modules,
    correlationLogger: { info() {}, error() {} },
    internalJobSecret: INTERNAL_JOB_SECRET,
    checkDbHealth: async () => "skipped",
    // A trailing slash, as an operator may configure it, must not double the path separator.
    webBaseUrl: `${WEB_BASE_URL}/`,
  });
  const privateRequest = (path: string, init: RequestInit = {}) =>
    app.request(`/api/v1${path}`, { ...init, headers: serviceHeaders(ORGANIZER) });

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
  const anonymous = (path: string) =>
    app.request(`/api/v1/public/organizations/${organization.slug}/competitions${path}`);
  return {
    app,
    modules,
    organizationId,
    competitionId,
    base,
    slug: organization.slug,
    anonymous,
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
    const list = () => app.request("/api/v1/public/competitions");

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
      await app.request("/api/v1/public/competitions"),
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
    const open = await app.request(`/api/v1${base}/registration/open`, {
      method: "POST",
      headers: serviceHeaders(ORGANIZER),
    });
    expect(open.status).toBe(200);
    const discoverable = await app.request(`/api/v1/competitions/explore/${competitionId}`, {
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
    const { anonymous, modules, organizationId, competitionId } = await setup({ publish: true });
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

    const own = await app.request(
      `/api/v1/public/organizations/${slug}/competitions/${competitionId}`,
    );
    expect(own.status).toBe(200);
    for (const organizationSlug of ["otra-liga", "no-such-organization"]) {
      for (const suffix of PUBLIC_SUFFIXES) {
        const response = await app.request(
          `/api/v1/public/organizations/${organizationSlug}/competitions/${competitionId}${suffix}`,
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
    await modules.statistics.ports.rankings.replaceForCompetition(asCompetitionId(competitionId), [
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
    ]);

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
    const base = `/api/v1/organizations/${organizationId}/competitions/${competitionId}`;

    for (const path of [
      `${base}/standings`,
      `${base}/rankings`,
      `${base}/team-statistics`,
      `${base}/team-performance-ranking`,
      `${base}/participants`,
      base,
      "/api/v1/competitions/explore",
      `/api/v1/competitions/explore/${competitionId}`,
    ]) {
      const response = await app.request(path);
      expect({ path, status: response.status }).toEqual({ path, status: 401 });
    }
  });

  it("does not turn the public router into a way around authorization on private paths", async () => {
    const { app, slug, organizationId, competitionId } = await setup({ publish: true });

    // A stranger with valid service auth is still refused the private table.
    const outsider = await app.request(
      `/api/v1/organizations/${organizationId}/competitions/${competitionId}/standings`,
      { headers: serviceHeaders("actor-outsider") },
    );
    expect(outsider.status).toBe(403);

    // Credentials are ignored, not required, on public paths.
    const withCredentials = await app.request(
      `/api/v1/public/organizations/${slug}/competitions/${competitionId}`,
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
    const internalPath = `/api/v1/internal/public-media/organizations/${slug}/competitions/${competitionId}/cover`;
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
      `/api/v1/internal/public-media/organizations/${slug}/competitions/${competitionId}/cover`,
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
      const response = await app.request(`/api/v1/internal/public-media${path}`, {
        headers: serviceHeaders(),
      });
      expect({ path, status: response.status }).toEqual({ path, status: 404 });
    }
    expect((await app.request(`/api/v1/public/organizations/${slug}`)).status).toBe(404);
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

    const response = await app.request(`/api/v1/public/organizations/${slug}`);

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
    const resolvedLogo = await app.request(
      `/api/v1/internal/public-media/organizations/${slug}/logo`,
      { headers: serviceHeaders() },
    );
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

    const response = await app.request("/api/v1/public/organizations/no-such-organization");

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
      `/api/v1/encounters/${second.encounter.id}/schedule-change-requests`,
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
      const response = await ctx.app.request("/api/v1/internal/teams/external-club-crests/run", {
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
