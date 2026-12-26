import { createEmptyPartialFlags, type PlayerStatisticRates } from "@futrob/statistics";
import { describe, expect, it } from "vite-plus/test";
import {
  competitionDataSource,
  unavailableRankingKinds,
  unobservedMetrics,
} from "./statistics-data-source.ts";

describe("competitionDataSource", () => {
  it("declares EA telemetry complete and leaves every ranking available", () => {
    const source = competitionDataSource(
      { resultSource: "ea-clubs", manualPlayerStatsEnabled: false },
      "player",
    );
    expect(source).toEqual({ resultSource: "ea-clubs", unavailableMetrics: [] });
    expect(unavailableRankingKinds(source)).toEqual([]);
  });

  it("keeps only what people can record when a manual competition captures player stats", () => {
    const source = competitionDataSource(
      { resultSource: "manual", manualPlayerStatsEnabled: true },
      "player",
    );
    expect(source.unavailableMetrics).toEqual([
      "minutes",
      "shots",
      "passAttempts",
      "passesMade",
      "tackleAttempts",
      "tacklesMade",
      "saves",
      "mvpAwards",
      "rating",
    ]);
    expect(unavailableRankingKinds(source)).toEqual(["rating", "mvp", "goalkeeper"]);
  });

  it("measures no individual metric when only scores are captured", () => {
    const source = competitionDataSource(
      { resultSource: "manual", manualPlayerStatsEnabled: false },
      "player",
    );
    expect(source.unavailableMetrics).toHaveLength(13);
    expect(unavailableRankingKinds(source)).toHaveLength(5);
  });

  it.each([true, false])(
    "measures a Team's goals from the score, whether scorers are recorded or not (%s)",
    (manualPlayerStatsEnabled) => {
      const settings = { resultSource: "manual" as const, manualPlayerStatsEnabled };
      const { unavailableMetrics } = competitionDataSource(settings, "team");
      expect(unavailableMetrics).not.toContain("goals");
      expect(unavailableMetrics).toContain("rating");
      expect(unavailableMetrics.includes("assists")).toBe(!manualPlayerStatsEnabled);
    },
  );
});

describe("unobservedMetrics", () => {
  const averages: PlayerStatisticRates = {
    goals: 1,
    assists: 0,
    shots: 3,
    passAttempts: null,
    passesMade: null,
    tackleAttempts: null,
    tacklesMade: null,
    saves: null,
    yellowCards: 0,
    redCards: 0,
    mvpAwards: null,
    rating: 7,
  };

  it("lists a metric no match measured, not one measured as zero or only in some matches", () => {
    const partial = {
      ...createEmptyPartialFlags(),
      minutes: true,
      shots: true,
      rating: true,
      passAttempts: true,
      passesMade: true,
      tackleAttempts: true,
      tacklesMade: true,
      saves: true,
      mvpAwards: true,
    };
    const unknown = [
      "passAttempts",
      "passesMade",
      "tackleAttempts",
      "tacklesMade",
      "saves",
      "mvpAwards",
    ];
    expect(unobservedMetrics({ minutes: 90, averages, partial })).toEqual(unknown);
    expect(unobservedMetrics({ minutes: 0, averages, partial })).toEqual(["minutes", ...unknown]);
  });
});
