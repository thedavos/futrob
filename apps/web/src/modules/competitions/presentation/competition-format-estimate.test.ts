import { describe, expect, it } from "vite-plus/test";
import { estimateMatchCounts } from "./competition-format-estimate.ts";

describe("estimateMatchCounts", () => {
  it("estimates a Swiss field as ⌈log₂ n⌉ rounds of ⌊n/2⌋ encounters, whatever the legs", () => {
    expect(estimateMatchCounts("swiss", 8, "double", 1, 1)).toMatchObject({
      rounds: 3,
      encounters: 12,
    });
    expect(estimateMatchCounts("swiss", 9, "single", 1, 1)).toMatchObject({
      rounds: 4,
      encounters: 16,
    });
    expect(estimateMatchCounts("swiss", 2, "single", 1, 1)).toMatchObject({
      rounds: 1,
      encounters: 1,
    });
  });

  it("counts a single round robin", () => {
    expect(estimateMatchCounts("league", 8, "single", 1, 1)).toMatchObject({
      rounds: 7,
      encounters: 28,
    });
    expect(estimateMatchCounts("league", 5, "single", 1, 1)).toMatchObject({
      rounds: 5,
      encounters: 10,
    });
  });

  it("doubles a round robin when teams meet home and away", () => {
    expect(estimateMatchCounts("league", 8, "double", 1, 1)).toMatchObject({
      rounds: 14,
      encounters: 56,
    });
  });

  it("counts a single-elimination bracket without using rounds", () => {
    expect(estimateMatchCounts("knockout", 8, "double", 1, 1)).toMatchObject({
      rounds: 3,
      encounters: 7,
    });
  });

  it("adds a group stage and a knockout of the top two from each group", () => {
    expect(estimateMatchCounts("groups-knockout", 8, "single", 1, 1)).toMatchObject({
      rounds: 5,
      encounters: 15,
    });
  });

  it("adds playoffs for half the field, rounded down to a power of two", () => {
    expect(estimateMatchCounts("league-playoffs", 8, "single", 1, 1)).toMatchObject({
      rounds: 9,
      encounters: 31,
    });
  });

  it("returns nothing when the team count cannot estimate a calendar", () => {
    expect(estimateMatchCounts("league", 1, "single", 1, 1)).toBeNull();
  });
});

describe("matches by stage", () => {
  it("separates single fixtures from two-match knockout series", () => {
    expect(estimateMatchCounts("knockout", 8, "double", 1, 2)).toEqual({
      rounds: 3,
      encounters: 7,
      matches: 14,
    });
    expect(estimateMatchCounts("groups-knockout", 8, "single", 1, 2)?.matches).toBe(18);
    expect(estimateMatchCounts("league-playoffs", 8, "single", 2, 1)?.matches).toBe(59);
    expect(estimateMatchCounts("league", 8, "double", 2, 1)?.matches).toBe(112);
    expect(estimateMatchCounts("swiss", 9, "double", 2, 1)?.matches).toBe(32);
  });
  it("does not estimate for unsupported team counts", () => {
    expect(estimateMatchCounts("groups-knockout", 257, "single", 1, 1)).toBeNull();
    expect(estimateMatchCounts("league", 1, "single", 1, 1)).toBeNull();
  });
});
