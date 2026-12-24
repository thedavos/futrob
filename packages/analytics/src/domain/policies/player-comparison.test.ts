import { describe, it, expect } from "vite-plus/test";
import { comparePlayerForm } from "./player-comparison.ts";

const samples = Array.from({ length: 11 }, (_, i) => ({
  role: i < 5 ? "attack" : "defense",
  appearance: {
    rating: i < 5 ? 8 : i < 10 ? 6 : 10,
    goals: 0,
    assists: i === 0 ? null : 1,
    passesMade: i === 0 ? 6 : 1,
    passAttempts: i === 0 ? 8 : 1,
  },
}));
describe("Player Plus", () => {
  it.each([0, 1, 5, 9])("says how many of the 10 appearances %i leaves missing", (count) => {
    const few = samples.slice(0, count);
    const expected = { status: "insufficient", count, required: 10, missing: 10 - count };
    expect(comparePlayerForm(few, false)).toEqual({ ...expected, periodCovered: true });
    expect(comparePlayerForm(few, false, null, false)).toEqual({
      ...expected,
      periodCovered: false,
    });
  });
  it("keeps unknown positions in their own group", () => {
    const rows = samples.slice(0, 10).map((row, i) => (i < 2 ? { ...row, role: "unknown" } : row));
    expect(comparePlayerForm(rows, false)).toMatchObject({
      roles: [
        { role: "unknown", count: 2 },
        { role: "attack", count: 3 },
        { role: "defense", count: 5 },
      ],
    });
  });
  it("compares only two complete blocks and weights pass accuracy by attempts", () => {
    expect(comparePlayerForm(samples, false)).toEqual({
      status: "ready",
      current: { rating: 8, goals: 0, assists: null, accuracy: 10 / 12 },
      previous: { rating: 6, goals: 0, assists: 1, accuracy: 1 },
      delta: { rating: 2, goals: 0, assists: null, accuracyPoints: -16.6667 },
      roles: [
        { role: "attack", count: 5, rating: 8 },
        { role: "defense", count: 5, rating: 6 },
      ],
    });
  });
  it("does not invent observations when coverage is missing", () => {
    const missingLineup = {
      status: "partial",
      reason: "missing_lineup",
      count: 11,
      required: 10,
      missing: 0,
      periodCovered: true,
    };
    expect(comparePlayerForm(samples, false, 0)).toEqual(missingLineup);
    expect(comparePlayerForm(samples, false, 9)).toEqual(missingLineup);
    expect(comparePlayerForm(samples, false, 10)).toMatchObject({ status: "ready" });
    expect(comparePlayerForm(samples, true)).toMatchObject({
      status: "partial",
      reason: "provider_error",
    });
    expect(
      comparePlayerForm(
        samples
          .slice(0, 10)
          .map((row) => ({ ...row, appearance: { ...row.appearance, passAttempts: 0 } })),
        false,
      ),
    ).toMatchObject({ current: { accuracy: null } });
  });
});
