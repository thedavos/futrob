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
  it("compares only two complete blocks and weights pass accuracy by attempts", () => {
    expect(comparePlayerForm(samples, false)).toEqual({
      status: "ready",
      current: { rating: 8, goals: 0, assists: null, accuracy: 10 / 12 },
      previous: { rating: 6, goals: 0, assists: 1, accuracy: 1 },
      roles: [
        { role: "attack", count: 5, rating: 8 },
        { role: "defense", count: 5, rating: 6 },
      ],
    });
  });
  it("does not invent observations when coverage is missing", () => {
    expect(comparePlayerForm(samples, false, 0)).toEqual({ status: "partial" });
    expect(comparePlayerForm(samples, false, 9)).toEqual({ status: "partial" });
    expect(comparePlayerForm(samples, false, 10)).toMatchObject({ status: "ready" });
    expect(comparePlayerForm(samples, true)).toEqual({ status: "partial" });
    expect(comparePlayerForm(samples.slice(0, 9), false)).toEqual({
      status: "insufficient",
      count: 9,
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
