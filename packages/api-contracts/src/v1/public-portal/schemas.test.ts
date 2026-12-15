import { describe, expect, it } from "vite-plus/test";
import {
  getPublicBracketResponseSchema,
  getPublicCalendarResponseSchema,
  getPublicRankingResponseSchema,
  getPublicFixtureResponseSchema,
  getPublicResultResponseSchema,
  getPublicTeamsResponseSchema,
  getPublicCompetitionResponseSchema,
  getPublicOrganizationResponseSchema,
  getPublicStandingsQuerySchema,
  getPublicStandingsResponseSchema,
  getPublicTeamResponseSchema,
  listPublicCompetitionsResponseSchema,
  publicCompetitionSchema,
  publicIncludes,
} from "./schemas.ts";
import {
  publicCompetitionCoverPath,
  publicOrganizationLogoPath,
  publicResultSocialPath,
} from "./media-paths.ts";

const competition = {
  name: "Copa Barranco",
  status: "published",
  format: "league",
  platform: "playstation",
  gameEdition: "fc26",
  region: "south-america",
  timeZone: "America/Lima",
  startsOn: "2026-11-01",
  endsOn: null,
  approvedTeamCount: 2,
  coverPreset: "league",
} as const;

const standingRow = {
  position: 1,
  teamName: "Barranco FC",
  played: 1,
  wins: 1,
  draws: 0,
  losses: 0,
  goalsFor: 2,
  goalsAgainst: 0,
  goalDifference: 2,
  points: 3,
  form: ["win"],
} as const;

const calendarEntry = {
  roundNumber: 1,
  scheduledStartAt: "2026-11-08T20:00:00.000Z",
  homeTeamName: "Barranco FC",
  awayTeamName: "Surquillo United",
  status: "scheduled",
  score: null,
} as const;

describe("public portal wire schemas", () => {
  it.each([
    ["organizationId", "org-1"],
    ["id", "competition-1"],
    ["createdByActorId", "actor-1"],
    ["creationKey", "key-1"],
  ])("rejects %s on the portada instead of passing it through", (key, value) => {
    expect(getPublicCompetitionResponseSchema.safeParse({ competition }).success).toBe(true);
    expect(
      getPublicCompetitionResponseSchema.safeParse({
        competition: { ...competition, [key]: value },
      }).success,
    ).toBe(false);
  });

  it("rejects private statistics keys on a standings row", () => {
    const body = (row: object) => ({
      standings: { rows: [row], swiss: null, qualifyingSpots: null, updatedAt: null },
    });
    expect(getPublicStandingsResponseSchema.safeParse(body(standingRow)).success).toBe(true);
    for (const extra of [
      { organizationId: "org-1" },
      { teamId: "team-1" },
      { playerProfileId: "profile-1" },
    ]) {
      expect(
        getPublicStandingsResponseSchema.safeParse(body({ ...standingRow, ...extra })).success,
      ).toBe(false);
    }
  });

  it("admits the Swiss tie-break fields and progress, but no team ids on them", () => {
    const body = (swiss: object | null) => ({
      standings: {
        rows: [{ ...standingRow, buchholz: 6, byes: 1, withdrawn: true }],
        swiss,
        qualifyingSpots: null,
        updatedAt: null,
      },
    });
    const progress = { roundsTotal: 3, roundsCompleted: 1, currentRound: 2, isFinal: false };
    expect(getPublicStandingsResponseSchema.safeParse(body(progress)).success).toBe(true);
    expect(
      getPublicStandingsResponseSchema.safeParse(body({ ...progress, withdrawnTeamIds: ["t"] }))
        .success,
    ).toBe(false);
  });

  it("accepts negative Buchholz from sanctioned opponents", () => {
    const parsed = getPublicStandingsResponseSchema.parse({
      standings: {
        rows: [{ ...standingRow, buchholz: -3, byes: 0, withdrawn: false }],
        swiss: null,
        qualifyingSpots: 2,
        updatedAt: null,
      },
    });
    expect(parsed.standings.rows[0]?.buchholz).toBe(-3);
  });

  it("rejects candidates, slots and provider payloads on a calendar entry", () => {
    const body = (entry: object) => ({ calendar: { timeZone: "America/Lima", entries: [entry] } });
    expect(getPublicCalendarResponseSchema.safeParse(body(calendarEntry)).success).toBe(true);
    for (const extra of [
      { candidates: [] },
      { slots: [] },
      { payload: { secret: 1 } },
      { fixturePlanId: "plan-1" },
    ]) {
      expect(
        getPublicCalendarResponseSchema.safeParse(body({ ...calendarEntry, ...extra })).success,
      ).toBe(false);
    }
  });

  it("accepts only opaque match references and SHA-256 versions in the round response", () => {
    const calendar = { timeZone: "America/Lima", entries: [calendarEntry] };
    const ref = "r".repeat(22);
    const version = "a".repeat(64);
    const parse = (graphicVersions: object) =>
      getPublicCalendarResponseSchema.safeParse({ calendar, graphicVersions }).success;
    expect(parse({ [ref]: version })).toBe(true);
    expect(parse({ "internal-id": version })).toBe(false);
    expect(parse({ [ref]: { revision: 3 } })).toBe(false);
    expect(parse({ [ref]: "pending" })).toBe(false);
  });

  it("admits only goals on a calendar score", () => {
    const body = (score: unknown) => ({
      calendar: {
        timeZone: "America/Lima",
        entries: [{ ...calendarEntry, status: "official", score }],
      },
    });
    expect(
      getPublicCalendarResponseSchema.safeParse(body([{ homeGoals: 3, awayGoals: 1 }])).success,
    ).toBe(true);
    expect(
      getPublicCalendarResponseSchema.safeParse(
        body([{ homeGoals: 3, awayGoals: 1, providerMatchRef: "ea-1" }]),
      ).success,
    ).toBe(false);
  });

  it("refuses internal references on bracket sides, rankings and teams", () => {
    const encounter = {
      order: 1,
      scheduledStartAt: "2026-11-08T20:00:00.000Z",
      officialMatchCount: 1,
      home: { kind: "team", name: "Barranco FC" },
      away: { kind: "group_rank", group: "A", rank: 2 },
      status: "scheduled",
      score: null,
      winner: null,
    };
    const bracket = (value: object) => ({
      bracket: {
        timeZone: "UTC",
        stages: [
          {
            kind: "knockout",
            rounds: [
              { number: 1, scheduledStartAt: encounter.scheduledStartAt, encounters: [value] },
            ],
          },
        ],
      },
    });
    expect(getPublicBracketResponseSchema.safeParse(bracket(encounter)).success).toBe(true);
    for (const side of [
      { kind: "team", name: "Barranco FC", teamId: "team-1" },
      { kind: "winner", encounterId: "encounter-1" },
      { kind: "group_rank", group: "group-internal-1", rank: 1 },
    ]) {
      expect(
        getPublicBracketResponseSchema.safeParse(bracket({ ...encounter, home: side })).success,
      ).toBe(false);
    }

    const row = {
      position: 1,
      playerName: "AnaGol_10",
      teamName: null,
      value: 3,
      matchesPlayed: 2,
    };
    const ranking = (value: object) => ({
      ranking: { kind: "scorer", rows: [value], updatedAt: null },
    });
    expect(getPublicRankingResponseSchema.safeParse(ranking(row)).success).toBe(true);
    expect(
      getPublicRankingResponseSchema.safeParse(ranking({ ...row, playerProfileId: "profile-1" }))
        .success,
    ).toBe(false);
    expect(
      getPublicTeamsResponseSchema.safeParse({ teams: [{ name: "Barranco FC", teamId: "t" }] })
        .success,
    ).toBe(false);
  });

  it("only admits publicly visible statuses", () => {
    for (const status of ["draft", "registration", "archived"]) {
      expect(publicCompetitionSchema.safeParse({ ...competition, status }).success).toBe(false);
    }
  });

  it.each([
    ["organizationId", "org-1"],
    ["status", "draft"],
    ["name", "Copa Barranco"],
  ])("rejects %s on a public listing so a sitemap only carries an address", (key, value) => {
    const listing = {
      organizationSlug: "liga-norte",
      competitionKey: "competition-1",
      updatedAt: "2026-11-08T20:00:00.000Z",
    };
    expect(
      listPublicCompetitionsResponseSchema.safeParse({ competitions: [listing] }).success,
    ).toBe(true);
    expect(
      listPublicCompetitionsResponseSchema.safeParse({
        competitions: [{ ...listing, [key]: value }],
      }).success,
    ).toBe(false);
  });

  it("reads include as a comma-separated list of known opt-ins only", () => {
    expect(getPublicStandingsQuerySchema.parse({ include: "tables,deductions,team_refs" })).toEqual(
      { include: "tables,deductions,team_refs" },
    );
    expect(getPublicStandingsQuerySchema.safeParse({ include: "tables,secret" }).success).toBe(
      false,
    );
    expect(getPublicStandingsQuerySchema.safeParse({ include: "tables," }).success).toBe(false);
    expect([...publicIncludes("tables,deductions")]).toEqual(["tables", "deductions"]);
    expect(publicIncludes(undefined).size).toBe(0);
  });

  it("addresses public media by slug and competition key", () => {
    expect(publicOrganizationLogoPath("liga norte")).toBe(
      "/media/public/organizations/liga%20norte/logo",
    );
    expect(publicResultSocialPath("liga norte", "copa/1", "a_b-1")).toBe(
      "/media/public/organizations/liga%20norte/competitions/copa%2F1/results/a_b-1/social.png",
    );
    expect(publicCompetitionCoverPath("liga-norte", "copa/1")).toBe(
      "/media/public/organizations/liga-norte/competitions/copa%2F1/cover",
    );
  });

  it.each([
    ["email", "ana@example.com"],
    ["actorId", "actor-1"],
    ["organizationId", "org-1"],
    ["teamId", "team-1"],
  ])("rejects %s on a public team page and on its roster", (key, value) => {
    const team = {
      ref: "Zk3pQ9wX1aB2",
      name: "Barranco FC",
      crestUrl: null,
      roster: [{ playerName: "AnaGol_10" }],
      results: [{ ...calendarEntry, status: "official", score: [{ homeGoals: 2, awayGoals: 1 }] }],
      standings: [{ stageKind: "league", groupLabel: null, row: standingRow }],
    };
    expect(getPublicTeamResponseSchema.safeParse({ team }).success).toBe(true);
    expect(getPublicTeamResponseSchema.safeParse({ team: { ...team, [key]: value } }).success).toBe(
      false,
    );
    expect(
      getPublicTeamResponseSchema.safeParse({
        team: { ...team, roster: [{ playerName: "AnaGol_10", [key]: value }] },
      }).success,
    ).toBe(false);
  });

  it.each([
    ["dispute", { status: "open" }],
    ["reason", "Alineación indebida"],
    ["rawPayload", { matchId: "ea-1" }],
  ])("rejects %s on a public team result", (key, value) => {
    const result = {
      ...calendarEntry,
      status: "official",
      score: [{ homeGoals: 2, awayGoals: 1 }],
      [key]: value,
    };
    expect(
      getPublicTeamResponseSchema.safeParse({
        team: {
          ref: "Zk3pQ9wX1aB2",
          name: "Barranco FC",
          crestUrl: null,
          roster: [],
          results: [result],
          standings: [],
        },
      }).success,
    ).toBe(false);
  });

  it("lists organization competitions without internal ids, listing flags or drafts", () => {
    const listed = {
      competitionKey: "competition-1",
      name: "Copa Barranco",
      status: "published",
      format: "league",
      startsOn: "2026-11-01",
      endsOn: null,
      coverPreset: null,
      coverImageUrl:
        "https://futrob.app/media/public/organizations/liga-norte/competitions/competition-1/cover?v=1a2b",
    };
    const body = (competition: object, organization: object = {}) => ({
      organization: { slug: "liga-norte", name: "Liga Norte", logoUrl: null, ...organization },
      competitions: [competition],
    });
    expect(getPublicOrganizationResponseSchema.safeParse(body(listed)).success).toBe(true);
    for (const competition of [
      { ...listed, status: "draft" },
      { ...listed, exploreListing: "listed" },
      { ...listed, organizationId: "org-1" },
    ]) {
      expect(getPublicOrganizationResponseSchema.safeParse(body(competition)).success).toBe(false);
    }
    expect(
      getPublicOrganizationResponseSchema.safeParse(body(listed, { id: "org-1" })).success,
    ).toBe(false);
  });
});

it("admits only the public result projection with one or two official scores", () => {
  const side = { name: "Barranco", crestUrl: null };
  const leg = { homeGoals: 0, awayGoals: 2 };
  const result = {
    ref: "a".repeat(22),
    version: "f".repeat(64),
    url: "https://futrob.app/liga/copa/results/" + "a".repeat(22),
    competitionName: competition.name,
    stageKind: "league",
    roundNumber: 1,
    home: side,
    away: { ...side, name: "Surquillo" },
    score: [leg],
    resultOrigin: "walkover",
  };
  const accepts = (changes: Record<string, unknown>) =>
    getPublicResultResponseSchema.safeParse({ result: { ...result, ...changes } }).success;
  expect(accepts({})).toBe(true);
  expect(accepts({ score: [leg, leg] })).toBe(true);
  for (const change of [
    { score: [] },
    { score: [leg, leg, leg] },
    { score: [{ ...leg, eaMatchId: "private" }] },
    { home: { ...side, actorId: "private" } },
    { revision: 2 },
    { resultOrigin: "ea" },
    { ref: "encounter_id" },
  ]) {
    expect(accepts(change)).toBe(false);
  }
});

it("limits a fixture to its public teams and kickoff, with no score or evidence", () => {
  const fixture = {
    ref: "f".repeat(22),
    version: "a".repeat(64),
    url: "https://futrob.app/liga/copa/calendar",
    competitionName: competition.name,
    stageKind: "league",
    roundNumber: 2,
    home: { name: "Norte", crestUrl: null },
    away: { name: "Sur", crestUrl: null },
    scheduledStartAt: "2026-08-02T03:30:00Z",
    timeZone: "America/Lima",
  };
  expect(getPublicFixtureResponseSchema.safeParse({ fixture }).success).toBe(true);
  for (const changes of [
    { score: null },
    { resultOrigin: "walkover" },
    { timeZone: "" },
    { scheduledStartAt: "tomorrow" },
    { home: { ...fixture.home, actorId: "hidden" } },
    { rawPayload: {} },
  ]) {
    expect(
      getPublicFixtureResponseSchema.safeParse({ fixture: { ...fixture, ...changes } }).success,
    ).toBe(false);
  }
});
