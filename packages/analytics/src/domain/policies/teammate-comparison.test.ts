import { describe, expect, it } from "vite-plus/test";
import { compareWithTeammate } from "./teammate-comparison.ts";
import {
  absence,
  countingRadar,
  day,
  gap,
  line,
  mate,
  match,
  radarOf,
  season,
  UNREPORTED,
} from "./player-match.fixtures.ts";

describe("compareWithTeammate", () => {
  it("uses only the matches both players shared", () => {
    const comparison = compareWithTeammate(
      [
        match(0, {
          outcome: "loss",
          own: line({ goals: 1, shots: 4, passesMade: 9, passAttempts: 10, isMvp: true }),
          teammates: [mate("7", { goals: 2, shots: 2, passesMade: 1, passAttempts: 2 })],
        }),
        match(1, { own: line({ goals: 9, rating: 10 }), teammates: [mate("8")] }),
        absence(2),
        gap(3),
        match(4, {
          outcome: "draw",
          own: line({ goals: 0, shots: 1, passesMade: 10, passAttempts: 90, rating: 8 }),
          teammates: [mate("7", { goals: 0, shots: 0, rating: 6 })],
        }),
      ],
      "7",
      countingRadar,
    );

    expect(comparison).toMatchObject({
      status: "ready",
      teammateId: "7",
      sharedMatches: 2,
      sharedPeriod: { from: day(0), to: day(4) },
      record: { wins: 0, draws: 1, losses: 1, winRate: 0 },
      player: {
        stats: {
          rating: { value: 7.5, sampleCount: 2 },
          goals: { total: 1, perMatch: 0.5 },
          mvps: { total: 1 },
          // Weighted by attempts: 19/100, not the mean of 90 % and 11 %.
          passAccuracy: { state: "available", value: 0.19, made: 19, attempts: 100 },
          shotConversion: { value: 0.2 },
        },
        radar: [{ score: 2 }, { score: 2 }, { score: 2 }, { score: 2 }, { score: 2 }],
      },
      teammate: { displayName: "Mate 7", stats: { shotConversion: { value: 1, attempts: 2 } } },
    });
  });

  it("never sets values from different matches side by side", () => {
    const passes = { passesMade: 9, passAttempts: 10 };
    const comparison = compareWithTeammate(
      [
        match(0, { own: line(passes), teammates: [mate("7", UNREPORTED)] }),
        match(1, { own: line(UNREPORTED), teammates: [mate("7", passes)] }),
      ],
      "7",
      (appearances) =>
        radarOf(appearances.some(({ line: { passesMade } }) => passesMade !== null) ? 90 : null),
    );
    const nothingComparable = {
      stats: {
        rating: { value: null, sampleCount: 0 },
        passesMade: { total: null, sampleCount: 0 },
        mvps: { total: null, sampleCount: 0 },
        passAccuracy: { state: "missing", sampleCount: 0 },
      },
      radar: radarOf(null),
    };
    expect(comparison).toMatchObject({
      sharedMatches: 2,
      player: nothingComparable,
      teammate: nothingComparable,
    });
  });

  it("samples each metric over the matches where both reported it", () => {
    const comparison = compareWithTeammate(
      [
        match(0, {
          own: line({ rating: 8, goals: 1, shots: 2 }),
          teammates: [mate("7", { rating: 6, goals: 0, shots: 4 })],
        }),
        match(1, {
          own: line({ rating: 10, goals: 5, shots: 5 }),
          teammates: [mate("7", { rating: null, goals: 1, shots: null })],
        }),
      ],
      "7",
      countingRadar,
    );
    expect(comparison).toMatchObject({
      player: {
        stats: {
          rating: { value: 8, sampleCount: 1 },
          goals: { total: 6, sampleCount: 2 },
          shotConversion: { value: 0.5, attempts: 2, sampleCount: 1 },
        },
      },
      teammate: {
        stats: {
          rating: { value: 6, sampleCount: 1 },
          goals: { total: 1, sampleCount: 2 },
          shotConversion: { value: 0, attempts: 4, sampleCount: 1 },
        },
      },
    });
  });

  it("tells a reported 0/0 and a zero apart from missing data", () => {
    const comparison = compareWithTeammate(
      [match(0, { own: line(), teammates: [mate("7", { rating: null, tacklesMade: null })] })],
      "7",
      countingRadar,
    );
    expect(comparison).toMatchObject({
      player: {
        stats: {
          goals: { total: 0, perMatch: 0, sampleCount: 1 },
          passAccuracy: { state: "zero_denominator", value: null, attempts: 0, sampleCount: 1 },
        },
      },
      teammate: {
        stats: {
          rating: { value: null, sampleCount: 0 },
          tacklesMade: { total: null, perMatch: null, sampleCount: 0 },
          tackleSuccess: { state: "missing", value: null, attempts: null, sampleCount: 0 },
        },
      },
    });
  });

  it("adds the metrics relevant to either role", () => {
    const comparison = compareWithTeammate(
      season(1, () => ({
        teammates: [mate("1", { position: "goalkeeper", role: "goalkeeper" })],
      })),
      "1",
      countingRadar,
    );
    expect(comparison).toMatchObject({ roleMetrics: ["shots", "saves"] });
  });

  it.each(["me", "opponent", ""])("does not find %j among the teammates", (id) => {
    expect(
      compareWithTeammate(
        season(5, () => ({ teammates: [mate("7")] })),
        id,
        countingRadar,
      ),
    ).toEqual({ status: "teammate_not_found" });
  });

  it("finds nobody without matches", () => {
    expect(compareWithTeammate([], "7", countingRadar)).toEqual({ status: "teammate_not_found" });
  });
});
