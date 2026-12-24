import {
  createOrganizationResponseSchema,
  getMyPlayerCardResponseSchema,
  getMyPlayerInsightsResponseSchema,
  getMyTeammateComparisonResponseSchema,
} from "@futrob/api-contracts";
import { asActorId, asOrganizationId } from "@futrob/shared-kernel";
import { describe, expect, it, vi } from "vite-plus/test";
import { expectMatchesOpenApi } from "@/http/contract/openapi-contract.ts";
import { buildAppWithModules, createFetch, serviceHeaders } from "@/http/http-app.harness.ts";
import { parseResponse } from "@/http/parse-response.ts";

const PLAYER = "actor-insights-player";
const SUPERUSER = "actor-insights-superuser";
const CLUB = "10754";
const OTHER_CLUB = "44001";
const SECTIONS = ["", "/teammates/mate", "/card"] as const;
const FIRST_KICKOFF = Date.UTC(2026, 7, 1, 20) / 1_000;
const DAY = 86_400;

/** An EA payload of `count` league matches, one per day, all with the same teammate. */
function clubMatches(clubId: string, count: number, teammate = "mate") {
  return Array.from({ length: count }, (_, n) => ({
    matchId: `${clubId}-${n}`,
    timestamp: FIRST_KICKOFF + n * DAY,
    clubs: {
      [clubId]: { goals: n % 2 === 0 ? "3" : "1", details: { name: `Club ${clubId}` } },
      "999": { goals: "1", details: { name: "Rival FC" } },
    },
    players: {
      [clubId]: {
        "922546779": {
          playername: "Vcaliari",
          pos: "forward",
          goals: "1",
          assists: "0",
          shots: "4",
          passattempts: "10",
          passesmade: "9",
          tackleattempts: "2",
          tacklesmade: "1",
          redcards: "0",
          mom: n === 0 ? "1" : "0",
          rating: "8.00",
        },
        [teammate]: { playername: `Name ${teammate}`, pos: "midfielder", rating: "7.00" },
      },
      "999": { rival: { playername: "Rival Cap", rating: "9.00" } },
    },
  }));
}

interface SetupOptions {
  readonly matches?: number;
  readonly failedMatchType?: string;
  /** Replaces the score of every league match. */
  readonly score?: Readonly<Record<string, string | null>>;
}

async function setup(options: SetupOptions = {}) {
  const egress: string[] = [];
  const { app, modules } = buildAppWithModules(
    createFetch((url) => {
      if (!url.includes("/clubs/matches")) return Response.json([]);
      const query = new URL(url).searchParams;
      egress.push(query.get("matchType") ?? "");
      if (query.get("matchType") === options.failedMatchType) {
        return new Response("upstream unavailable", { status: 502 });
      }
      if (query.get("matchType") !== "leagueMatch") return Response.json([]);
      return Response.json(
        query.get("clubIds") === OTHER_CLUB
          ? clubMatches(OTHER_CLUB, 3, "other-mate")
          : clubMatches(CLUB, options.matches ?? 10).map((match) =>
              options.score
                ? { ...match, clubs: { [CLUB]: options.score, "999": options.score } }
                : match,
            ),
      );
    }),
  );
  await modules.organizations.repositories.platformRoles.assignSuperuser({
    actorId: asActorId(SUPERUSER),
    role: "superuser",
    assignedByActorId: asActorId(SUPERUSER),
    createdAt: new Date(),
  });
  const send = (actor: string, method: string, path: string, body: unknown) =>
    app.request(`/v1${path}`, {
      method,
      headers: serviceHeaders(actor),
      body: JSON.stringify(body),
    });
  const onboard = async (actor: string, identifier: string, clubs: readonly string[]) => {
    await send(actor, "POST", "/identity/onboarding/player", {
      gameAccount: { identifier, platform: "playstation", gameEdition: "FC 26" },
    });
    for (const externalClubId of clubs) {
      const associated = await send(actor, "POST", "/players/me/external-club", {
        providerKey: "ea-clubs",
        externalClubId,
        platform: "common-gen5",
        gameEdition: "fc26",
        name: "Fera Enjaulada",
        imageUrl: null,
      });
      expect(associated.status).toBe(201);
    }
  };
  return {
    app,
    modules,
    egress,
    send,
    onboard,
    setPlus: (actor: string, status: "active" | "canceled") =>
      modules.billing.playerPlus.assign(asActorId(SUPERUSER), asActorId(actor), { status }, "test"),
    read: (section: string, actor = PLAYER, club = CLUB, period = "") =>
      app.request(`/v1/players/me/insights${section}?externalClubId=${club}${period}`, {
        headers: serviceHeaders(actor),
      }),
  };
}

async function setupPlus(options?: Parameters<typeof setup>[0]) {
  const context = await setup(options);
  await context.onboard(PLAYER, "Vcaliari", [CLUB, OTHER_CLUB]);
  await context.setPlus(PLAYER, "active");
  return context;
}

describe("Player Plus analysis access", () => {
  it("denies a free player on every section before reading EA", async () => {
    const { onboard, read, egress } = await setup();
    await onboard(PLAYER, "Vcaliari", [CLUB]);
    for (const section of SECTIONS) {
      const response = await read(section);
      expect(response.status).toBe(402);
      const body = await response.json();
      expect(body).toMatchObject({ code: "analytics.player_insights_not_in_plan" });
      expect(Object.keys(body).sort()).toEqual(["code", "messageKey", "requestId"]);
    }
    expect(egress).toEqual([]);
  });

  it("requires authentication and one club", async () => {
    const { app } = await setup();
    for (const section of SECTIONS) {
      const path = `/v1/players/me/insights${section}`;
      expect((await app.request(`${path}?externalClubId=${CLUB}`)).status).toBe(401);
      expect((await app.request(path, { headers: serviceHeaders(PLAYER) })).status).toBe(400);
    }
  });

  it("stops at once when personal access is revoked, even with the window cached", async () => {
    const { read, setPlus, egress } = await setupPlus();
    for (const section of SECTIONS) expect((await read(section)).status).toBe(200);
    // Three match types once: the sections share the club window instead of refetching it.
    expect(egress).toHaveLength(3);
    await setPlus(PLAYER, "canceled");
    for (const section of SECTIONS) {
      const denied = await read(section);
      expect(denied.status).toBe(402);
      expect(denied.headers.get("cache-control")).toBe("no-store");
      expect(await denied.text()).not.toContain("Vcaliari");
    }
    expect(egress).toHaveLength(3);
  });

  it.each(["pro", "league"])("follows the organizer benefit of a %s creator", async (planKey) => {
    const { send, onboard, read } = await setup();
    await onboard(PLAYER, "Vcaliari", [CLUB]);
    const { organizationId } = await parseResponse(
      createOrganizationResponseSchema,
      await send(PLAYER, "POST", "/organizations", { name: "Liga Plus", timeZone: "UTC" }),
    );
    const plan = async (key: string) => {
      const path = `/organizations/${asOrganizationId(organizationId)}/billing/plan`;
      const body = { planKey: key, state: { status: "active" }, reason: "test" };
      expect((await send(SUPERUSER, "PUT", path, body)).status).toBe(200);
    };
    await plan(planKey);
    expect((await read("")).status).toBe(402);
    expect((await send(PLAYER, "PUT", "/players/me/plan", { enabled: true })).status).toBe(200);
    for (const section of SECTIONS) expect((await read(section)).status).toBe(200);
    await plan("free");
    for (const section of SECTIONS) expect((await read(section)).status).toBe(402);
  });

  it("forbids a club the player is not associated with, without reading EA", async () => {
    const { read, egress } = await setupPlus();
    for (const section of SECTIONS) {
      const response = await read(section, PLAYER, "31337");
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ code: "analytics.player_club_forbidden" });
    }
    expect(egress).toEqual([]);
  });

  it("never reuses an answer across clubs, periods, accounts or actors", async () => {
    const { read, onboard, setPlus } = await setupPlus();
    const insights = async (...args: Parameters<typeof read>) => {
      const body = await parseResponse(getMyPlayerInsightsResponseSchema, await read(...args));
      if (body.status !== "ready") throw new Error(body.status);
      return {
        matches: body.report.matches,
        teammates: body.chemistry.teammates.map(({ teammateId }) => teammateId),
      };
    };
    expect(await insights("")).toEqual({ matches: 10, teammates: ["mate"] });
    expect(await insights("", PLAYER, OTHER_CLUB)).toEqual({
      matches: 3,
      teammates: ["other-mate"],
    });
    const twoDays = "&from=2026-08-02T00:00:00.000Z&to=2026-08-04T00:00:00.000Z";
    expect(await insights("", PLAYER, CLUB, twoDays)).toMatchObject({ matches: 2 });

    // Another subscriber of the same club shares the EA window, not the analysis.
    const teammate = "actor-insights-teammate";
    await onboard(teammate, "Name mate", [CLUB]);
    expect((await read("", teammate)).status).toBe(402);
    await setPlus(teammate, "active");
    expect(await insights("", teammate)).toEqual({ matches: 10, teammates: ["922546779"] });
    expect(await insights("")).toEqual({ matches: 10, teammates: ["mate"] });
  });

  it("keeps the free profile available when the entitlement check fails", async () => {
    const { app, modules, read } = await setupPlus();
    modules.billing.playerPlus.read = () => Promise.reject(new Error("billing is down"));
    const free = await app.request(`/v1/players/me/game-profile?externalClubId=${CLUB}`, {
      headers: serviceHeaders(PLAYER),
    });
    expect(free.status).toBe(200);
    expect(await free.json()).toMatchObject({ status: "ready", profile: { sampleSize: 10 } });
    expect((await read("")).status).toBe(500);
  });
});

describe("Player Plus analysis content", () => {
  it("reports the recent window without spending organization sync jobs", async () => {
    const { read, modules } = await setupPlus();
    const enqueue = vi.spyOn(modules.gameData.jobs, "enqueue");
    const response = await read("");
    await expectMatchesOpenApi(response.clone(), "get", "/players/me/insights");
    const body = await parseResponse(getMyPlayerInsightsResponseSchema, response);
    expect(body).toMatchObject({
      status: "ready",
      scope: {
        requestedPeriod: null,
        observedPeriod: { from: "2026-08-01T20:00:00.000Z", to: "2026-08-10T20:00:00.000Z" },
        coverage: { status: "complete", gaps: [], missingLineups: 0 },
      },
      report: {
        matches: 10,
        record: { wins: 5, draws: 5, losses: 0, winRate: 0.5 },
        rating: { value: 8, sampleCount: 10 },
        goals: { total: 10, perMatch: 1 },
        mvps: { total: 1 },
        bestMatch: { providerKey: "ea-clubs", externalMatchId: `${CLUB}-0`, isMvp: true },
      },
      chemistry: {
        baseline: { includesSharedMatches: true, matches: 10 },
        bestPair: { status: "ready", teammateId: "mate", sharedMatches: 10 },
      },
      streaks: { status: "ready", scoring: { current: { length: 10, atLeast: true } } },
      consistency: { status: "ready", deviation: 0, sampleCount: 10 },
    });
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("scores the radar exactly as the free profile does", async () => {
    const { app, read } = await setupPlus();
    const insights = await (await read("")).json();
    const free = await (
      await app.request(`/v1/players/me/game-profile?externalClubId=${CLUB}`, {
        headers: serviceHeaders(PLAYER),
      })
    ).json();
    expect(insights.radar).toEqual(
      free.profile.attributes.map(({ category, score }: { category: string; score: number }) => ({
        attribute: category,
        score,
      })),
    );
  });

  it("flags a window that starts after the requested period", async () => {
    const { read } = await setupPlus({ matches: 1 });
    const period = "&from=2026-07-01T00:00:00.000Z&to=2026-09-01T00:00:00.000Z";
    expect(await (await read("", PLAYER, CLUB, period)).json()).toMatchObject({
      scope: {
        requestedPeriod: { from: "2026-07-01T00:00:00.000Z" },
        coverage: {
          status: "partial",
          gaps: ["starts_after_period"],
          windowStartsAt: "2026-08-01T20:00:00.000Z",
        },
      },
      report: { matches: 1 },
      chemistry: { bestPair: { status: "insufficient_sample", mostSharedMatches: 1 } },
      consistency: { status: "insufficient_sample", sampleCount: 1, required: 5 },
    });
  });

  it("answers an empty period without inventing zeros", async () => {
    const { read } = await setupPlus();
    const period = "&from=2026-09-01T00:00:00.000Z&to=2026-09-02T00:00:00.000Z";
    expect(await (await read("", PLAYER, CLUB, period)).json()).toMatchObject({
      scope: { observedPeriod: null },
      report: { matches: 0, rating: { value: null }, goals: { total: null }, bestMatch: null },
      streaks: { status: "unavailable", reason: "no_appearances" },
      consistency: { status: "missing_data" },
    });
  });

  it("compares a teammate, but neither an opponent nor the player", async () => {
    const { read } = await setupPlus();
    const response = await read("/teammates/mate");
    await expectMatchesOpenApi(
      response.clone(),
      "get",
      "/players/me/insights/teammates/{teammateId}",
    );
    const body = await parseResponse(getMyTeammateComparisonResponseSchema, response);
    expect(body).toMatchObject({
      status: "ready",
      sharedMatches: 10,
      player: { displayName: "Vcaliari", stats: { rating: { value: 8 } } },
      teammate: {
        displayName: "Name mate",
        // EA sent no passes for the teammate, so neither side has a comparable value.
        stats: { rating: { value: 7 }, passAccuracy: { state: "missing", value: null } },
      },
    });
    for (const id of ["rival", "922546779", "nobody"]) {
      expect(await (await read(`/teammates/${id}`)).json()).toMatchObject({
        status: "teammate_not_found",
        scope: { observedPeriod: null, coverage: { status: "complete", gaps: [] } },
      });
    }
  });

  it("keeps the coverage when an incomplete window could hide the teammate", async () => {
    const { read } = await setupPlus({ failedMatchType: "playoffMatch" });
    const response = await read("/teammates/playoff-mate");
    await expectMatchesOpenApi(
      response.clone(),
      "get",
      "/players/me/insights/teammates/{teammateId}",
    );
    expect(await parseResponse(getMyTeammateComparisonResponseSchema, response)).toMatchObject({
      status: "teammate_not_found",
      scope: { coverage: { status: "partial", gaps: ["provider_error"] } },
    });
  });

  it.each([
    ["missing", {}, { draws: 0, unknown: 10, winRate: null }, null],
    ["null", { goals: null }, { draws: 0, unknown: 10, winRate: null }, null],
    ["0-0", { goals: "0" }, { draws: 10, unknown: 0, winRate: 0 }, 0],
  ])("reads a %s EA score, also from the cached window", async (_, score, record, goals) => {
    const { read, egress } = await setupPlus({ score });
    for (let reads = 0; reads < 2; reads += 1) {
      const body = await parseResponse(getMyPlayerInsightsResponseSchema, await read(""));
      expect(body).toMatchObject({
        report: { record, bestMatch: { goalsFor: goals, goalsAgainst: goals } },
        chemistry: { teammates: [{ record }] },
      });
    }
    expect(egress).toHaveLength(3);
  });

  it("builds a card without ids, contact data or teammates", async () => {
    const { read } = await setupPlus();
    const response = await read("/card");
    await expectMatchesOpenApi(response.clone(), "get", "/players/me/insights/card");
    const text = await response.clone().text();
    const body = await parseResponse(getMyPlayerCardResponseSchema, response);
    expect(body).toMatchObject({
      status: "ready",
      card: {
        gamertag: "Vcaliari",
        club: { name: "Fera Enjaulada", crestUrl: null, initials: "FE" },
        position: "forward",
        matches: 10,
        futrobRating: { status: "ready", formula: { source: "futrob", role: "attack" } },
      },
    });
    for (const secret of [PLAYER, "922546779", CLUB, "mate", "Rival", "@"]) {
      expect(text).not.toContain(secret);
    }
  });

  it("asks for a club, then for a game account", async () => {
    const { read, setPlus } = await setup();
    await setPlus(PLAYER, "active");
    for (const section of SECTIONS) {
      expect(await (await read(section)).json()).toEqual({ status: "needs_club" });
    }
  });
});
