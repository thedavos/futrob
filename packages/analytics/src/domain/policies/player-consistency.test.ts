import { describe, expect, it } from "vite-plus/test";
import type { MatchOutcome } from "../entities/player-match.ts";
import { measureRatingConsistency, summarizeStreaks } from "./player-consistency.ts";
import { absence, day, gap, line, match, season } from "./player-match.fixtures.ts";

function winsOf(matches: ReturnType<typeof season>) {
  const streaks = summarizeStreaks(matches, false);
  if (streaks.status !== "ready") throw new Error(streaks.reason);
  return streaks.wins;
}
const results = (outcomes: readonly MatchOutcome[], from = 0) =>
  outcomes.map((outcome, n) => match(from + n, { outcome }));

describe("summarizeStreaks", () => {
  it("reports current and longest streaks with their dates, whatever the input order", () => {
    const matches = results(["loss", "win", "win", "win", "draw", "win", "win"]);
    const expected = {
      current: { length: 2, from: day(5), to: day(6), atLeast: false },
      longest: { length: 3, from: day(1), to: day(3), atLeast: false },
      sampleCount: 7,
    };
    expect(winsOf(matches)).toEqual(expected);
    expect(winsOf([...matches].reverse())).toEqual(expected);
  });

  it("ends the current streak on a draw", () => {
    expect(winsOf(results(["win", "draw"])).current).toEqual({
      length: 0,
      from: null,
      to: null,
      atLeast: false,
    });
  });

  it.each([1, 5, 9, 10, 50])("marks %i straight wins as a lower bound of the window", (count) => {
    const { current, longest } = winsOf(season(count));
    expect(current).toEqual({ length: count, from: day(0), to: day(count - 1), atLeast: true });
    expect(longest).toEqual(current);
  });

  it("continues through a confirmed absence but not through a missing lineup", () => {
    const around = (middle: ReturnType<typeof match>) =>
      winsOf([...results(["loss", "win", "win"]), middle, ...results(["win"], 4)]);
    expect(around(absence(3)).current).toMatchObject({ length: 3, atLeast: false });
    expect(around(gap(3))).toMatchObject({
      current: { length: 1, from: day(4), atLeast: true },
      longest: { length: 2, atLeast: true },
    });
  });

  it("breaks at a gap that shares its timestamp with an appearance", () => {
    const tied = { ...gap(1), externalMatchId: "tied" };
    expect(winsOf([...results(["win", "win", "win"]), tied]).longest?.length).toBe(1);
  });

  it("does not claim a current streak when the sample ends in a gap", () => {
    expect(winsOf([...results(["loss", "win", "win"]), gap(3)])).toMatchObject({
      current: null,
      longest: { length: 2, atLeast: true },
    });
  });

  it("counts scoring and assisting, and breaks on unreported values", () => {
    const goals = [1, 2, null, 1, 0];
    const streaks = summarizeStreaks(
      season(5, (n) => ({ own: line({ goals: goals[n] ?? null, assists: null }) })),
      false,
    );
    expect(streaks).toMatchObject({
      scope: "recent_window",
      scoring: {
        current: { length: 0 },
        longest: { length: 2, from: day(0), to: day(1), atLeast: true },
        sampleCount: 4,
      },
      assisting: { current: null, longest: null, sampleCount: 0 },
    });
  });

  it("claims nothing without appearances or with an incomplete window", () => {
    expect(summarizeStreaks([], false)).toEqual({
      status: "unavailable",
      reason: "no_appearances",
    });
    expect(summarizeStreaks([absence(0)], false)).toMatchObject({ reason: "no_appearances" });
    expect(summarizeStreaks(season(10), true)).toEqual({
      status: "unavailable",
      reason: "incomplete_window",
    });
  });
});

describe("measureRatingConsistency", () => {
  const rated = (ratings: readonly (number | null)[]) =>
    measureRatingConsistency(ratings.map((rating) => line({ rating })));

  it("uses the population standard deviation of the valid ratings", () => {
    expect(rated([6, 8, 6, 8, null, 7, 7])).toEqual({
      status: "ready",
      formula: "population_standard_deviation",
      deviation: Math.sqrt(4 / 6),
      mean: 7,
      lowest: 6,
      highest: 8,
      sampleCount: 6,
      required: 5,
    });
  });

  it("is zero for identical ratings and counts a rating of 0", () => {
    expect(rated([7, 7, 7, 7, 7])).toMatchObject({ status: "ready", deviation: 0 });
    expect(rated([0, 0, 0, 0, 0])).toMatchObject({ status: "ready", mean: 0 });
  });

  it("tells a short sample from missing ratings", () => {
    expect(rated([7, 7, 7, 7, null])).toEqual({
      status: "insufficient_sample",
      sampleCount: 4,
      required: 5,
    });
    expect(rated([null, null])).toMatchObject({ status: "missing_data", sampleCount: 0 });
    expect(rated([])).toMatchObject({ status: "missing_data", sampleCount: 0 });
  });
});
