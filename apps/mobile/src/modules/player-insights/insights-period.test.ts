import { describe, expect, it } from "vite-plus/test";
import { compactPeriod } from "./insights-format";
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

describe("statistics period labels", () => {
  const localDay = (year: number, month: number, date: number) =>
    new Date(year, month - 1, date, 12).toISOString();
  const to = localDay(2026, 12, 25);
  it("keeps the day order and states the month only once in both languages", () => {
    const period = { from: localDay(2026, 12, 12), to };
    expect(compactPeriod("es", period)).toBe("12 – 25 dic");
    expect(compactPeriod("en", period, true)).toBe("Dec 12 – 25, 2026");
    expect(compactPeriod("es", { from: to, to })).toBe("25 dic");
  });
  it("preserves dates across month and year boundaries", () => {
    expect(compactPeriod("es", { from: localDay(2026, 11, 30), to })).toBe("30 nov – 25 dic");
    const label = compactPeriod("es", { from: localDay(2025, 12, 31), to });
    expect(label).toMatch(/31.*dic.*2025.*25.*dic.*2026/);
  });
});
