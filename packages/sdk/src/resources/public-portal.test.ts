import { describe, expect, it } from "vite-plus/test";
import { createFutrobClient } from "../client.ts";
import { FutrobApiError } from "../errors.ts";
import { mockFetch, requestUrl } from "../testing/mock-fetch.ts";

const competition = {
  name: "Copa Barranco",
  status: "published",
  format: "league",
  platform: "playstation",
  gameEdition: "fc26",
  region: "south-america",
  timeZone: "America/Lima",
  startsOn: null,
  endsOn: null,
  approvedTeamCount: 2,
  coverPreset: null,
};

const REF = { organizationSlug: "liga-norte", competitionKey: "copa" };

describe("public portal SDK resource", () => {
  it("reads every resource anonymously and encodes both parts of the key", async () => {
    const requests: { url: string; authorization: string | null }[] = [];
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        const url = requestUrl(input);
        requests.push({ url, authorization: new Headers(init?.headers).get("authorization") });
        if (
          url.endsWith("/standings?include=tables,deductions,team_refs") ||
          url.endsWith("/standings?include=tables,deductions,team_refs,graphics,crests")
        ) {
          return Response.json({ standings: { rows: [], swiss: null, updatedAt: null } });
        }
        if (url.endsWith("/results/" + "a".repeat(22))) {
          return Response.json({
            result: {
              ref: "a".repeat(22),
              version: "b".repeat(64),
              url: "https://futrob.app/liga-norte/copa/results/" + "a".repeat(22),
              competitionName: competition.name,
              stageKind: "league",
              roundNumber: 1,
              home: { name: "Barranco", crestUrl: null },
              away: { name: "Real", crestUrl: null },
              score: [{ homeGoals: 1, awayGoals: 0 }],
              resultOrigin: null,
            },
          });
        }
        if (
          url.endsWith("/calendar?include=origin") ||
          url.endsWith("/calendar?include=origin,graphics") ||
          url.endsWith("/calendar?include=origin,share")
        ) {
          return Response.json({ calendar: { timeZone: "America/Lima", entries: [] } });
        }
        if (url.endsWith("/teams?include=refs")) return Response.json({ teams: [] });
        if (url.endsWith("/bracket")) return Response.json({ bracket: null });
        if (url.endsWith("/rules")) {
          return Response.json({
            rules: { format: "league", teams: null, stages: [], maxRosterSize: null },
          });
        }
        if (url.endsWith("/rankings/mvp")) {
          return Response.json({ ranking: { kind: "mvp", rows: [], updatedAt: null } });
        }
        return Response.json({ competition });
      }),
    });

    const ref = { organizationSlug: "liga/norte", competitionKey: "copa barranco/1" };
    await client.publicPortal.getCompetition(ref);
    await client.publicPortal.getStandings(ref);
    await client.publicPortal.getStandings(ref, { includeGraphics: true, includeCrests: true });
    await client.publicPortal.getCalendar(ref);
    await client.publicPortal.getCalendar(ref, { includeShare: true });
    await client.publicPortal.getCalendar(ref, { includeGraphics: true });
    await client.publicPortal.getResult(ref, "a".repeat(22));
    await client.publicPortal.getTeams(ref);
    await client.publicPortal.getRules(ref);
    await client.publicPortal.getBracket(ref);
    await client.publicPortal.getRanking(ref, "mvp");

    const base =
      "https://app.example.com/api/v1/public/organizations/liga%2Fnorte/competitions/copa%20barranco%2F1";
    expect(requests).toEqual(
      [
        "?include=cover",
        "/standings?include=tables,deductions,team_refs",
        "/standings?include=tables,deductions,team_refs,graphics,crests",
        "/calendar?include=origin",
        "/calendar?include=origin,share",
        "/calendar?include=origin,graphics",
        "/results/" + "a".repeat(22),
        "/teams?include=refs",
        "/rules",
        "/bracket",
        "/rankings/mvp",
      ].map((suffix) => ({ url: `${base}${suffix}`, authorization: null })),
    );
  });

  it("reads calendar entries with or without the administrative origin (#356)", async () => {
    const entry = {
      roundNumber: 1,
      scheduledStartAt: "2026-11-08T20:00:00.000Z",
      homeTeamName: "Barranco FC",
      awayTeamName: "Surquillo United",
      status: "official",
      score: [{ homeGoals: 3, awayGoals: 0 }],
    };
    let entries: unknown[] = [entry];
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async () =>
        Response.json({ calendar: { timeZone: "America/Lima", entries } }),
      ),
    });
    const legacy = await client.publicPortal.getCalendar(REF);
    expect(legacy.calendar.entries[0]?.resultOrigin).toBeUndefined();
    entries = [{ ...entry, resultOrigin: "walkover" }];
    const current = await client.publicPortal.getCalendar(REF);
    expect(current.calendar.entries[0]?.resultOrigin).toBe("walkover");
    entries = [{ ...entry, resultOrigin: "walkover", reason: "leaked" }];
    await expect(client.publicPortal.getCalendar(REF)).rejects.toThrow();
  });

  it("reads standings and a bracket from an API with or without the fixture outcome fields", async () => {
    const encounter = {
      order: 1,
      scheduledStartAt: "2026-11-08T20:00:00.000Z",
      officialMatchCount: 2,
      home: { kind: "team", name: "Barranco FC" },
      away: { kind: "team", name: "Surquillo United" },
      status: "official",
      score: [
        { homeGoals: 3, awayGoals: 0 },
        { homeGoals: 0, awayGoals: 1 },
      ],
    };
    const bracketOf = (value: object) => ({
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
    const clientAnswering = (standings: object, bracket: object) =>
      createFutrobClient({
        baseUrl: "https://app.example.com/api/v1",
        fetchImpl: mockFetch(async (input) =>
          Response.json(requestUrl(input).endsWith("/bracket") ? bracket : { standings }),
        ),
      });
    const table = { rows: [], swiss: null, updatedAt: null };

    // An API deployed before the fields existed: they read as null.
    const previous = clientAnswering(table, bracketOf(encounter));
    expect((await previous.publicPortal.getStandings(REF)).standings.qualifyingSpots).toBeNull();
    expect(
      (await previous.publicPortal.getBracket(REF)).bracket?.stages[0]?.rounds[0]?.encounters[0]
        ?.winner,
    ).toBeNull();

    const current = clientAnswering(
      { ...table, qualifyingSpots: 2 },
      bracketOf({ ...encounter, winner: "home" }),
    );
    expect((await current.publicPortal.getStandings(REF)).standings.qualifyingSpots).toBe(2);
    expect(
      (await current.publicPortal.getBracket(REF)).bracket?.stages[0]?.rounds[0]?.encounters[0]
        ?.winner,
    ).toBe("home");
  });

  it("refuses a body that carries a private key the contract does not allow", async () => {
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async () =>
        Response.json({ competition: { ...competition, organizationId: "org-1" } }),
      ),
    });

    await expect(client.publicPortal.getCompetition(REF)).rejects.toThrow();
  });

  it("surfaces the not-found code for an unpublished competition", async () => {
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async () =>
        Response.json(
          {
            code: "public_portal.competition_not_found",
            messageKey: "errors.public_portal.competition_not_found",
          },
          { status: 404 },
        ),
      ),
    });

    const error = await client.publicPortal.getStandings(REF).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(FutrobApiError);
    expect(error).toMatchObject({ status: 404, code: "public_portal.competition_not_found" });
  });

  it("lists published competitions anonymously from the public root", async () => {
    const requests: { url: string; authorization: string | null }[] = [];
    const listing = {
      organizationSlug: "liga-norte",
      competitionKey: "copa",
      updatedAt: "2026-11-08T20:00:00.000Z",
    };
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        requests.push({
          url: requestUrl(input),
          authorization: new Headers(init?.headers).get("authorization"),
        });
        return Response.json({ competitions: [listing] });
      }),
    });

    await expect(client.publicPortal.listCompetitions()).resolves.toEqual({
      competitions: [listing],
    });
    expect(requests).toEqual([
      { url: "https://app.example.com/api/v1/public/competitions", authorization: null },
    ]);
  });

  it("reads a team page and an organization page anonymously by their public addresses", async () => {
    const requests: { url: string; authorization: string | null }[] = [];
    const team = {
      ref: "Zk3pQ9wX1aB2",
      name: "Barranco FC",
      crestUrl: null,
      roster: [{ playerName: "AnaGol_10" }],
      results: [],
      standings: [],
    };
    const organization = {
      organization: { slug: "liga norte", name: "Liga Norte", logoUrl: null },
      competitions: [],
    };
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input, init) => {
        const url = requestUrl(input);
        requests.push({ url, authorization: new Headers(init?.headers).get("authorization") });
        return Response.json(url.includes("/teams/") ? { team } : organization);
      }),
    });

    expect((await client.publicPortal.getTeam(REF, "Zk3pQ9wX1aB2")).team.roster).toEqual([
      { playerName: "AnaGol_10" },
    ]);
    expect((await client.publicPortal.getOrganization("liga norte")).organization.name).toBe(
      "Liga Norte",
    );
    expect(requests).toEqual([
      {
        url: "https://app.example.com/api/v1/public/organizations/liga-norte/competitions/copa/teams/Zk3pQ9wX1aB2",
        authorization: null,
      },
      {
        url: "https://app.example.com/api/v1/public/organizations/liga%20norte",
        authorization: null,
      },
    ]);
  });

  it("refuses a team page that carries a member email", async () => {
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async () =>
        Response.json({
          team: {
            ref: "Zk3pQ9wX1aB2",
            name: "Barranco FC",
            crestUrl: null,
            roster: [{ playerName: "AnaGol_10", email: "ana@example.com" }],
            results: [],
            standings: [],
          },
        }),
      ),
    });

    await expect(client.publicPortal.getTeam(REF, "Zk3pQ9wX1aB2")).rejects.toThrow();
  });

  it("resolves the storage key of a public image on the internal media route", async () => {
    const urls: string[] = [];
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input) => {
        urls.push(requestUrl(input));
        return Response.json({ key: "competition-covers/org-1/cover.png", version: "1a2b3c4d" });
      }),
    });

    expect(await client.publicMedia.resolveCompetitionCover(REF)).toEqual({
      key: "competition-covers/org-1/cover.png",
      version: "1a2b3c4d",
    });
    await client.publicMedia.resolveOrganizationLogo("liga-norte");
    expect(urls).toEqual([
      "https://app.example.com/api/v1/internal/public-media/organizations/liga-norte/competitions/copa/cover",
      "https://app.example.com/api/v1/internal/public-media/organizations/liga-norte/logo",
    ]);
  });

  it("supports opt-in progress/champion on getCompetition and composite getCover (#406)", async () => {
    const urls: string[] = [];
    const client = createFutrobClient({
      baseUrl: "https://app.example.com/api/v1",
      fetchImpl: mockFetch(async (input) => {
        const url = requestUrl(input);
        urls.push(url);
        if (url.endsWith("/cover")) {
          return Response.json({
            competition: {
              ...competition,
              progress: { official: 3, total: 6, percent: 50, completed: false },
              championName: null,
            },
            standings: { rows: [], swiss: null, updatedAt: null },
            calendar: { timeZone: "America/Lima", entries: [] },
            rankings: {
              scorer: { kind: "scorer", rows: [], updatedAt: null },
              assister: { kind: "assister", rows: [], updatedAt: null },
              rating: { kind: "rating", rows: [], updatedAt: null },
            },
          });
        }
        return Response.json({
          competition: {
            ...competition,
            progress: { official: 3, total: 6, percent: 50, completed: false },
            championName: "Barranco FC",
          },
        });
      }),
    });

    const comp = await client.publicPortal.getCompetition(REF, {
      include: ["cover", "progress", "champion"],
    });
    const cover = await client.publicPortal.getCover(REF);

    expect(urls).toEqual([
      "https://app.example.com/api/v1/public/organizations/liga-norte/competitions/copa?include=cover,progress,champion",
      "https://app.example.com/api/v1/public/organizations/liga-norte/competitions/copa/cover",
    ]);
    expect(comp.competition.championName).toBe("Barranco FC");
    expect(cover.competition.progress).toEqual({
      official: 3,
      total: 6,
      percent: 50,
      completed: false,
    });
    expect(Object.keys(cover.rankings).sort()).toEqual(["assister", "rating", "scorer"]);
  });
});

describe("public result PNG transport", () => {
  const query = { format: "feed", locale: "es", v: "b".repeat(64) } as const;
  const ref = "a".repeat(22);
  const client = (fetchImpl: typeof fetch) =>
    createFutrobClient({ baseUrl: "https://app.example.com/api/v1", fetchImpl }).publicPortal;
  it("sends the version and format, retains structured errors and honors cancellation", async () => {
    const controller = new AbortController();
    const api = client(
      mockFetch((input, init) => {
        expect(requestUrl(input)).toBe(
          `https://app.example.com/api/v1/public/organizations/liga-norte/competitions/copa/results/${ref}/graphic?format=feed&locale=es&v=${query.v}`,
        );
        expect(new Headers(init?.headers).get("accept")).toBe("image/png");
        expect(init?.signal?.aborted).toBe(controller.signal.aborted);
        init?.signal?.throwIfAborted();
        return Response.json(
          {
            code: "public_portal.competition_not_found",
            messageKey: "errors.public_portal.competition_not_found",
          },
          { status: 404 },
        );
      }),
    );
    await expect(
      api.getResultGraphic(REF, ref, query, { signal: controller.signal }),
    ).rejects.toMatchObject({ status: 404 });
    controller.abort();
    await expect(
      api.getResultGraphic(REF, ref, query, { signal: controller.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
  it("refuses JSON success, invalid signatures, excessive declared size and overflowing streams", async () => {
    for (const response of [
      Response.json({}),
      new Response("invalid", { headers: { "content-type": "image/png" } }),
      new Response("invalid", {
        headers: { "content-type": "image/png", "content-length": "99999999" },
      }),
    ]) {
      await expect(
        client(mockFetch(() => response)).getResultGraphic(REF, ref, query),
      ).rejects.toThrow(TypeError);
    }
    let canceled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        c.enqueue(new Uint8Array(1024 * 1024));
      },
      cancel() {
        canceled = true;
      },
    });
    const response = new Response(body, { headers: { "content-type": "image/png" } });
    await expect(
      client(mockFetch(() => response)).getResultGraphic(REF, ref, query),
    ).rejects.toThrow(RangeError);
    expect(canceled).toBe(true);
  });
});
