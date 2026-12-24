import { describe, expect, it } from "vite-plus/test";
import { buildPlayerInsights } from "./player-insights.ts";
import { buildPlayerCard, computeFutrobRating, FUTROB_RATING_WEIGHTS } from "./player-card.ts";
import { assessWindowCoverage } from "./window-coverage.ts";
import {
  absence,
  countingRadar,
  day,
  line,
  mate,
  match,
  radarOf,
  season,
} from "./player-match.fixtures.ts";

const insightsOf = (matches: ReturnType<typeof season>) =>
  buildPlayerInsights({ matches, windowIncomplete: false, scoreRadar: countingRadar });

describe("buildPlayerInsights", () => {
  it.each([0, 1, 5, 9, 10, 50])("reports a sample of %i matches", (count) => {
    const { report, observedPeriod, radar } = insightsOf([
      ...season(count, () => ({ own: line({ goals: 1, rating: 7 }) })),
      absence(60),
    ]);
    expect(report.matches).toBe(count);
    expect(report.record.wins).toBe(count);
    expect(report.goals).toEqual(
      count === 0
        ? { total: null, perMatch: null, sampleCount: 0 }
        : { total: count, perMatch: 1, sampleCount: count },
    );
    expect(observedPeriod).toEqual(count === 0 ? null : { from: day(0), to: day(count - 1) });
    expect(report.bestMatch === null).toBe(count === 0);
    expect(radar[0]?.score).toBe(count === 0 ? null : count);
  });

  it("picks the best match by rating, contributions, MVP and recency", () => {
    const bestOf = (...lines: Parameters<typeof line>[0][]) =>
      insightsOf(lines.map((own, n) => match(n, { own: line(own) }))).report.bestMatch
        ?.externalMatchId;
    expect(bestOf({ rating: 9 }, { rating: 8, goals: 5 })).toBe("match-000");
    expect(bestOf({ rating: 9, goals: 1 }, { rating: 9 })).toBe("match-000");
    expect(bestOf({ rating: 9, isMvp: true }, { rating: 9 })).toBe("match-000");
    expect(bestOf({ rating: 9 }, { rating: 9 })).toBe("match-001");
    expect(bestOf({ rating: null, goals: 5 })).toBeUndefined();
  });

  it("counts an explicit 0-0 as a draw but never a missing score", () => {
    const unscored = { outcome: "unknown", goalsFor: null, goalsAgainst: null } as const;
    const { report, chemistry, streaks } = insightsOf([
      match(0, { teammates: [mate("7")] }),
      match(1, { ...unscored, own: line({ rating: 9 }), teammates: [mate("7")] }),
      match(2, { outcome: "draw", goalsFor: 0, goalsAgainst: 0, teammates: [mate("7")] }),
      match(3),
    ]);
    const record = { wins: 1, draws: 1, losses: 0, unknown: 1, winRate: 0.5 };
    expect(report.record).toEqual({ ...record, wins: 2, winRate: 2 / 3 });
    expect(chemistry.teammates[0]?.record).toEqual(record);
    expect(report.bestMatch).toMatchObject({ rating: 9, ...unscored });
    // The unknown result breaks the winning streak instead of ending it as a draw would.
    expect(streaks).toMatchObject({
      wins: { longest: { length: 1 }, current: { length: 1, from: day(3) }, sampleCount: 3 },
    });
  });

  it("recommends the top opportunity, else a strength, else nothing", () => {
    const codeFor = (count: number, own: Parameters<typeof line>[0]) =>
      insightsOf(season(count, () => ({ own: line(own) }))).report.recommendation?.code;
    const neutral = { goals: 1, shots: 5, passesMade: 8, passAttempts: 10, redCards: null };
    expect(codeFor(5, { ...neutral, rating: 5 })).toBe("raise_average_rating");
    expect(codeFor(5, { ...neutral, rating: 9 })).toBe("maintain_strength");
    expect(codeFor(1, { ...neutral, rating: 9, passesMade: 0, passAttempts: 1 })).toBeUndefined();
  });
});

describe("computeFutrobRating", () => {
  it("scales the weighted attributes to 0–99", () => {
    expect(computeFutrobRating(radarOf(100), "attack")).toMatchObject({ value: 99 });
    expect(computeFutrobRating(radarOf(0), "attack")).toMatchObject({ value: 0 });
    expect(computeFutrobRating(radarOf(50), "unknown")).toMatchObject({
      status: "ready",
      value: 50,
      formula: { id: "futrob-rating-v1", source: "futrob", min: 0, max: 99 },
    });
  });

  it.each(Object.entries(FUTROB_RATING_WEIGHTS))("weights of %s add up to 1", (_, weights) => {
    expect(Object.values(weights).reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(1);
  });

  it("is unavailable when a weighted attribute is missing", () => {
    const radar = radarOf(80).map((item) =>
      item.attribute === "attack" ? { ...item, score: null } : item,
    );
    expect(computeFutrobRating(radar, "midfield")).toMatchObject({
      status: "unavailable",
      missingAttributes: ["attack"],
    });
    expect(computeFutrobRating(radar, "goalkeeper")).toMatchObject({ status: "ready" });
  });
});

describe("buildPlayerCard", () => {
  const cardOf = (matches: ReturnType<typeof season>, name = "Fera Enjaulada") =>
    buildPlayerCard({
      gamertag: "Davos",
      club: { name, crestUrl: null },
      matches,
      scoreRadar: countingRadar,
    });

  it("carries the real sample and nobody else's data", () => {
    const card = cardOf(
      season(3, () => ({ own: line({ goals: 1 }), teammates: [mate("teammate-secret")] })),
    );
    expect(card).toMatchObject({
      gamertag: "Davos",
      club: { initials: "FE" },
      position: "forward",
      matches: 3,
      goals: { total: 3 },
      period: { from: day(0), to: day(2) },
    });
    const serialized = JSON.stringify(card);
    for (const secret of ["teammate-secret", '"me"', "match-000", "Rival"]) {
      expect(serialized).not.toContain(secret);
    }
  });

  it("has no rating without appearances", () => {
    expect(cardOf([], "Óscar")).toMatchObject({
      matches: 0,
      period: null,
      club: { initials: "ÓS" },
      futrobRating: { status: "unavailable" },
    });
  });
});

describe("assessWindowCoverage", () => {
  const base = {
    periodStart: day(5),
    windowStartsAt: day(4),
    providerFailed: false,
    missingLineups: 0,
  };
  it("is complete only when the window reaches the period start without gaps", () => {
    expect(assessWindowCoverage(base)).toMatchObject({ status: "complete", gaps: [] });
    expect(assessWindowCoverage({ ...base, periodStart: null })).toMatchObject({ gaps: [] });
    expect(assessWindowCoverage({ ...base, windowStartsAt: day(6) })).toMatchObject({
      status: "partial",
      gaps: ["starts_after_period"],
    });
    expect(assessWindowCoverage({ ...base, windowStartsAt: null })).toMatchObject({
      gaps: ["starts_after_period"],
    });
    expect(
      assessWindowCoverage({ ...base, providerFailed: true, missingLineups: 2 }),
    ).toMatchObject({ gaps: ["provider_error", "missing_lineups"], missingLineups: 2 });
  });
});
