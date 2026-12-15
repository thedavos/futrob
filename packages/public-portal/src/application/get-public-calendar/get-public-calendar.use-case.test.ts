import { GetPublicFixtureUseCase } from "../get-public-fixture/get-public-fixture.use-case.ts";
import { GetPublicResultUseCase } from "../get-public-result/get-public-result.use-case.ts";
import { describe, expect, it } from "vite-plus/test";
import { GetPublicCalendarUseCase } from "./get-public-calendar.use-case.ts";
import {
  BARRANCO,
  COMPETITION_ID,
  MIRAFLORES,
  ORGANIZATION_ID,
  PUBLIC_KEY,
  SURQUILLO,
  TEAM_NAMES,
  competitionSource,
  countingCalendar,
  publishedReader,
  teamDirectory,
} from "../public-portal.test-helper.ts";

const NOW = new Date("2026-11-08T12:00:00.000Z");
const clock = { now: () => NOW };

describe("GetPublicCalendarUseCase", () => {
  it("lists encounters earliest first with public names and a derived status", async () => {
    const calendar = countingCalendar(async () => [
      {
        roundNumber: 2,
        scheduledStartAt: new Date("2026-11-15T20:00:00.000Z"),
        homeTeamId: SURQUILLO,
        awayTeamId: BARRANCO,
        officialScore: null,
      },
      {
        roundNumber: 1,
        scheduledStartAt: new Date("2026-11-08T20:00:00.000Z"),
        homeTeamId: BARRANCO,
        awayTeamId: SURQUILLO,
        officialScore: null,
      },
      {
        roundNumber: 1,
        scheduledStartAt: new Date("2026-11-01T20:00:00.000Z"),
        homeTeamId: BARRANCO,
        awayTeamId: SURQUILLO,
        officialScore: [{ homeGoals: 3, awayGoals: 1 }],
      },
      {
        roundNumber: 1,
        scheduledStartAt: new Date("2026-11-08T10:00:00.000Z"),
        homeTeamId: SURQUILLO,
        awayTeamId: BARRANCO,
        officialScore: null,
      },
    ]);
    const result = await new GetPublicCalendarUseCase({
      competitions: publishedReader(competitionSource()),
      calendar,
      teams: teamDirectory(TEAM_NAMES),
      clock,
    }).execute({ key: PUBLIC_KEY });

    expect(result.isOk() && result.value).toEqual({
      timeZone: "America/Lima",
      entries: [
        {
          roundNumber: 1,
          scheduledStartAt: new Date("2026-11-01T20:00:00.000Z"),
          homeTeamName: "Barranco FC",
          awayTeamName: "Surquillo United",
          status: "official",
          score: [{ homeGoals: 3, awayGoals: 1 }],
          resultOrigin: null,
        },
        {
          roundNumber: 1,
          scheduledStartAt: new Date("2026-11-08T10:00:00.000Z"),
          homeTeamName: "Surquillo United",
          awayTeamName: "Barranco FC",
          status: "awaiting_result",
          score: null,
          resultOrigin: null,
        },
        {
          roundNumber: 1,
          scheduledStartAt: new Date("2026-11-08T20:00:00.000Z"),
          homeTeamName: "Barranco FC",
          awayTeamName: "Surquillo United",
          status: "scheduled",
          score: null,
          resultOrigin: null,
        },
        {
          roundNumber: 2,
          scheduledStartAt: new Date("2026-11-15T20:00:00.000Z"),
          homeTeamName: "Surquillo United",
          awayTeamName: "Barranco FC",
          status: "scheduled",
          score: null,
          resultOrigin: null,
        },
      ],
    });
    expect(calendar.calls).toEqual([COMPETITION_ID]);
  });

  it("exposes only the calendar allowlist and no internal identifiers", async () => {
    const result = await new GetPublicCalendarUseCase({
      competitions: publishedReader(competitionSource()),
      calendar: countingCalendar(async () => [
        {
          roundNumber: 1,
          scheduledStartAt: new Date("2026-11-15T20:00:00.000Z"),
          homeTeamId: BARRANCO,
          awayTeamId: SURQUILLO,
          officialScore: null,
          candidates: [{ providerMatchRef: "ea-secret" }],
          fixturePlanId: "plan-secret",
        } as never,
      ]),
      teams: teamDirectory(TEAM_NAMES),
      clock,
    }).execute({ key: PUBLIC_KEY });

    expect(result.isOk()).toBe(true);
    if (!result.isOk()) return;
    expect(Object.keys(result.value).sort()).toEqual(["entries", "timeZone"]);
    expect(Object.keys(result.value.entries[0] ?? {}).sort()).toEqual([
      "awayTeamName",
      "homeTeamName",
      "resultOrigin",
      "roundNumber",
      "scheduledStartAt",
      "score",
      "status",
    ]);
    const wire = JSON.stringify(result.value);
    for (const internal of [
      BARRANCO,
      SURQUILLO,
      COMPETITION_ID,
      ORGANIZATION_ID,
      "ea-secret",
      "plan-secret",
    ]) {
      expect(wire).not.toContain(internal);
    }
  });

  it("shows the official score of each match and nothing else of the result", async () => {
    const result = await new GetPublicCalendarUseCase({
      competitions: publishedReader(competitionSource()),
      calendar: countingCalendar(async () => [
        {
          roundNumber: 1,
          scheduledStartAt: new Date("2026-11-01T20:00:00.000Z"),
          homeTeamId: BARRANCO,
          awayTeamId: SURQUILLO,
          officialScore: [
            { homeGoals: 2, awayGoals: 2, providerMatchRef: "ea-match-secret" } as never,
            { homeGoals: 0, awayGoals: 1 },
          ],
        },
      ]),
      teams: teamDirectory(TEAM_NAMES),
      clock,
    }).execute({ key: PUBLIC_KEY });

    expect(result.isOk() && result.value.entries.map((entry) => entry.score)).toEqual([
      [
        { homeGoals: 2, awayGoals: 2 },
        { homeGoals: 0, awayGoals: 1 },
      ],
    ]);
    expect(JSON.stringify(result.isOk() && result.value)).not.toContain("ea-match-secret");
  });

  it("says how an organizer officialized an Encounter, only once it is official (#356)", async () => {
    const result = await new GetPublicCalendarUseCase({
      competitions: publishedReader(competitionSource()),
      calendar: countingCalendar(async () => [
        {
          roundNumber: 1,
          scheduledStartAt: new Date("2026-11-01T20:00:00.000Z"),
          homeTeamId: BARRANCO,
          awayTeamId: SURQUILLO,
          officialScore: [{ homeGoals: 3, awayGoals: 0 }],
          resultOrigin: "walkover",
          reason: "secret-reason",
          approvedBy: "actor-secret",
        } as never,
        {
          roundNumber: 2,
          scheduledStartAt: new Date("2026-11-15T20:00:00.000Z"),
          homeTeamId: SURQUILLO,
          awayTeamId: BARRANCO,
          officialScore: null,
          resultOrigin: "manual_result",
        },
      ]),
      teams: teamDirectory(TEAM_NAMES),
      clock,
    }).execute({ key: PUBLIC_KEY });

    expect(result.isOk() && result.value.entries.map((entry) => entry.resultOrigin)).toEqual([
      "walkover",
      null,
    ]);
    const wire = JSON.stringify(result.isOk() && result.value);
    expect(wire).not.toContain("secret-reason");
    expect(wire).not.toContain("actor-secret");
  });

  it("skips an encounter with a team that has no public name", async () => {
    const result = await new GetPublicCalendarUseCase({
      competitions: publishedReader(competitionSource()),
      calendar: countingCalendar(async () => [
        {
          roundNumber: 1,
          scheduledStartAt: new Date("2026-11-15T20:00:00.000Z"),
          homeTeamId: BARRANCO,
          awayTeamId: MIRAFLORES,
          officialScore: null,
        },
      ]),
      teams: teamDirectory(new Map([[BARRANCO, "Barranco FC"]])),
      clock,
    }).execute({ key: PUBLIC_KEY });

    expect(result.isOk() && result.value.entries).toEqual([]);
  });

  it("does not read the fixture for an unpublished competition", async () => {
    const calendar = countingCalendar(async () => []);
    const result = await new GetPublicCalendarUseCase({
      competitions: publishedReader(competitionSource({ status: "registration" })),
      calendar,
      teams: teamDirectory(TEAM_NAMES),
      clock,
    }).execute({ key: PUBLIC_KEY });

    expect(result.isErr() && result.error.code).toBe("public_portal.competition_not_found");
    expect(calendar.calls).toEqual([]);
  });
});

describe("public result links", () => {
  const share = { ref: "a".repeat(22), stageKind: "league", revision: 3 } as const;
  const input = { key: PUBLIC_KEY, resultRef: share.ref };
  const entry = {
    homeTeamId: BARRANCO,
    awayTeamId: SURQUILLO,
    roundNumber: 1,
    scheduledStartAt: NOW,
    share,
    officialScore: [
      { homeGoals: 2, awayGoals: 0 },
      { homeGoals: 1, awayGoals: 3 },
    ],
  };

  it.each([
    null,
    competitionSource({ exploreListing: "unlisted" }),
    competitionSource({ status: "draft" }),
    competitionSource({ status: "archived" }),
    competitionSource({ status: "registration" }),
  ])("checks publication and listing before reading scores or teams (%#)", async (source) => {
    const deps = {
      competitions: publishedReader(source),
      calendar: countingCalendar(async () => [entry]),
      teams: teamDirectory(TEAM_NAMES),
      clock,
    };
    const fixture = await new GetPublicFixtureUseCase(deps).execute({
      key: PUBLIC_KEY,
      fixtureRef: share.ref,
    });
    expect(fixture.isErr()).toBe(true);
    const link = await new GetPublicResultUseCase(deps).execute(input);
    const calendar = await new GetPublicCalendarUseCase(deps).execute({
      key: PUBLIC_KEY,
      share: "required",
    });
    expect(link.isErr() && link.error.code).toBe("public_portal.competition_not_found");
    expect(calendar.isErr() && calendar.error.code).toBe("public_portal.competition_not_found");
    expect(deps.calendar.calls).toEqual([]);
    expect(deps.teams.calls).toBe(0);
  });

  it.each(["published", "paused", "finished"] as const)(
    "keeps both matches in slot order for a listed %s competition",
    async (status) => {
      const deps = {
        competitions: publishedReader(competitionSource({ status })),
        calendar: countingCalendar(async (_, options) => (options?.share ? [entry] : [])),
        teams: teamDirectory(TEAM_NAMES),
        clock,
      };
      const link = await new GetPublicResultUseCase(deps).execute(input);
      expect(link.isOk() && link.value.score).toEqual(entry.officialScore);
      const calendar = await new GetPublicCalendarUseCase(deps).execute({
        key: PUBLIC_KEY,
        share: "required",
      });
      expect(calendar.isOk() && calendar.value.entries[0]?.resultRef).toBe(share.ref);
    },
  );

  it("withdraws links for incomplete teams or a missing score", async () => {
    for (const deps of [
      { calendar: countingCalendar(async () => [entry]), teams: teamDirectory(new Map()) },
      {
        calendar: countingCalendar(async () => [{ ...entry, officialScore: null }]),
        teams: teamDirectory(TEAM_NAMES),
      },
    ]) {
      const result = await new GetPublicResultUseCase({
        ...deps,
        competitions: publishedReader(competitionSource()),
      }).execute(input);
      expect(result.isErr() && result.error.code).toBe("public_portal.competition_not_found");
    }
  });
});

describe("upcoming fixture distribution", () => {
  const fixture = { ref: "f".repeat(22), stageKind: "league" } as const;
  const entry = {
    fixture,
    scheduledStartAt: new Date("2026-11-08T15:00:00Z"),
    roundNumber: 1,
    homeTeamId: BARRANCO,
    awayTeamId: SURQUILLO,
    officialScore: null,
  };
  const input = { key: PUBLIC_KEY, fixtureRef: fixture.ref };
  it.each(["published", "paused", "finished"] as const)(
    "only distributes a fixture while play is active (%s)",
    async (status) => {
      const deps = {
        clock,
        competitions: publishedReader(competitionSource({ status })),
        calendar: countingCalendar(async () => [entry]),
        teams: teamDirectory(TEAM_NAMES),
      };
      const read = await new GetPublicFixtureUseCase(deps).execute(input);
      expect(read.isOk()).toBe(status === "published");
      if (status !== "published") expect(deps.calendar.calls).toEqual([]);
      const calendar = await new GetPublicCalendarUseCase(deps).execute({
        key: PUBLIC_KEY,
        fixtures: true,
      });
      expect(calendar.isOk() && calendar.value.entries[0]?.fixtureRef).toBe(
        status === "published" ? fixture.ref : undefined,
      );
    },
  );
  it("rejects kickoff, missing teams and an already recorded result", async () => {
    const deps = {
      clock,
      competitions: publishedReader(competitionSource()),
      calendar: countingCalendar(async () => [entry]),
      teams: teamDirectory(TEAM_NAMES),
    };
    for (const change of [
      { clock: { now: () => entry.scheduledStartAt } },
      { teams: teamDirectory(new Map()) },
      {
        calendar: countingCalendar(async () => [
          { ...entry, officialScore: [{ homeGoals: 1, awayGoals: 1 }] },
        ]),
      },
    ]) {
      const read = await new GetPublicFixtureUseCase({ ...deps, ...change }).execute(input);
      expect(read.isErr()).toBe(true);
    }
  });
});
