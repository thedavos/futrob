import { describe, expect, it } from "vite-plus/test";
import {
  fixtureGenerateDefaults,
  fixtureGenerateFields,
  validateFixtureGenerate,
  type FixtureGenerateContext,
  type FixtureGenerateValues,
} from "./fixture-generate-model.ts";

const now = new Date("2026-11-06T12:00:00.000Z");
const context = (overrides: Partial<FixtureGenerateContext> = {}): FixtureGenerateContext => ({
  format: "league",
  timeZone: "America/Lima",
  teamCount: 8,
  generationVersion: 1,
  ...overrides,
});
const values = (overrides: Partial<FixtureGenerateValues> = {}): FixtureGenerateValues => ({
  ...fixtureGenerateDefaults(context()),
  startsAt: "2026-12-01T20:00",
  ...overrides,
});

describe("fixtureGenerateFields", () => {
  it("asks each format only what its generator reads", () => {
    expect(fixtureGenerateFields("league")).toEqual(["startsAt", "intervalDays", "homeAndAway"]);
    expect(fixtureGenerateFields("knockout")).toEqual(["startsAt", "intervalDays"]);
    expect(fixtureGenerateFields("groups-knockout")).toEqual([
      "startsAt",
      "intervalDays",
      "homeAndAway",
      "groupCount",
      "qualifiersPerGroup",
    ]);
    expect(fixtureGenerateFields("league-playoffs")).toEqual([
      "startsAt",
      "intervalDays",
      "homeAndAway",
      "playoffTeams",
    ]);
    expect(fixtureGenerateFields("swiss")).toEqual(["startsAt", "intervalDays", "rounds"]);
  });
});

describe("fixtureGenerateDefaults", () => {
  it("suggests a week between rounds, two groups of qualifiers, four playoff Teams and ⌈log₂ n⌉ Swiss rounds", () => {
    expect(fixtureGenerateDefaults(context())).toEqual({
      startsAt: "",
      intervalDays: "7",
      homeAndAway: false,
      groupCount: "2",
      qualifiersPerGroup: "2",
      playoffTeams: "4",
      rounds: "3",
    });
    expect(fixtureGenerateDefaults(context({ teamCount: 3 }))).toMatchObject({
      qualifiersPerGroup: "1",
      playoffTeams: "3",
    });
  });
});

describe("validateFixtureGenerate", () => {
  it("reads the start in the competition time zone and sends only the league's fields", () => {
    expect(validateFixtureGenerate(values({ homeAndAway: true }), context(), now)).toEqual({
      ok: true,
      request: {
        generationVersion: 1,
        startsAt: "2026-12-02T01:00:00.000Z",
        roundIntervalDays: 7,
        homeAndAway: true,
      },
    });
  });

  it("sends groups and qualifiers for groups + knockout, and the playoff size for league + playoffs", () => {
    expect(
      validateFixtureGenerate(
        values({ groupCount: "4", qualifiersPerGroup: "2" }),
        context({ format: "groups-knockout" }),
        now,
      ),
    ).toMatchObject({ ok: true, request: { groups: { count: 4, qualifiersPerGroup: 2 } } });
    expect(
      validateFixtureGenerate(
        values({ playoffTeams: "6" }),
        context({ format: "league-playoffs" }),
        now,
      ),
    ).toMatchObject({ ok: true, request: { playoffs: { teamCount: 6 } } });
  });

  it("never sends return legs where the format has none", () => {
    for (const format of ["knockout", "swiss"] as const) {
      const result = validateFixtureGenerate(
        values({ homeAndAway: true }),
        context({ format }),
        now,
      );
      expect(result).toMatchObject({ ok: true, request: { homeAndAway: false } });
    }
    expect(validateFixtureGenerate(values(), context({ format: "swiss" }), now)).toMatchObject({
      request: { swiss: { rounds: 3 } },
    });
  });

  it("replaces the current calendar with the next generation version", () => {
    expect(validateFixtureGenerate(values(), context({ generationVersion: 3 }), now)).toMatchObject(
      { ok: true, request: { generationVersion: 3 } },
    );
  });

  it("refuses a missing or past start and a cadence below one whole day", () => {
    for (const startsAt of ["", "2026-01-01T20:00", "mañana"]) {
      expect(validateFixtureGenerate(values({ startsAt }), context(), now)).toEqual({
        ok: false,
        invalid: ["startsAt"],
      });
    }
    expect(validateFixtureGenerate(values({ intervalDays: "0" }), context(), now)).toEqual({
      ok: false,
      invalid: ["intervalDays"],
    });
  });

  it("refuses groups the server would: fewer than two Teams each, or more qualifiers than the smallest group", () => {
    const groups = context({ format: "groups-knockout", teamCount: 9 });
    expect(validateFixtureGenerate(values({ groupCount: "5" }), groups, now)).toEqual({
      ok: false,
      invalid: ["groupCount"],
    });
    expect(
      validateFixtureGenerate(values({ groupCount: "4", qualifiersPerGroup: "3" }), groups, now),
    ).toEqual({ ok: false, invalid: ["qualifiersPerGroup"] });
    expect(
      validateFixtureGenerate(values({ groupCount: "4", qualifiersPerGroup: "2" }), groups, now).ok,
    ).toBe(true);
  });

  it("refuses a playoff of fewer than two Teams or more than the competition has", () => {
    const playoffs = context({ format: "league-playoffs", teamCount: 6 });
    for (const playoffTeams of ["1", "7", "2.5"]) {
      expect(validateFixtureGenerate(values({ playoffTeams }), playoffs, now)).toEqual({
        ok: false,
        invalid: ["playoffTeams"],
      });
    }
  });

  it("refuses Swiss rounds beyond ⌊(n + 1) / 2⌋ and ignores fields of other formats", () => {
    const swiss = context({ format: "swiss" });
    expect(validateFixtureGenerate(values({ rounds: "5" }), swiss, now)).toEqual({
      ok: false,
      invalid: ["rounds"],
    });
    expect(validateFixtureGenerate(values({ rounds: "4", groupCount: "x" }), swiss, now).ok).toBe(
      true,
    );
  });
});
