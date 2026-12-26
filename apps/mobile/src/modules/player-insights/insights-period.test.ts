import { describe, expect, it } from "vite-plus/test";
import { insightsPeriod } from "./insights-period";

describe("insightsPeriod", () => {
  it("sends no bounds for the whole recent window", () => {
    expect(insightsPeriod("recent")).toBeUndefined();
  });

  it("covers whole local days with today included and an exclusive end", () => {
    const now = new Date(2026, 8, 10, 21, 30);
    expect(insightsPeriod("week", now)).toEqual({
      from: new Date(2026, 8, 4).toISOString(),
      to: new Date(2026, 8, 11).toISOString(),
    });
  });

  it("stays the same all day, so it can key a query", () => {
    expect(insightsPeriod("month", new Date(2026, 8, 10, 0, 1))).toEqual(
      insightsPeriod("month", new Date(2026, 8, 10, 23, 59)),
    );
  });
});
