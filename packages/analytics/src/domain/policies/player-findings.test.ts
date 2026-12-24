import { describe, expect, it } from "vite-plus/test";
import type { PlayerMatchLine, PlayerRole } from "../entities/player-match.ts";
import { findStrengthsAndOpportunities } from "./player-findings.ts";
import { day, line, radarOf, UNREPORTED } from "./player-match.fixtures.ts";

const period = { from: day(0), to: day(9) };

function analyze(count: number, overrides: Partial<PlayerMatchLine>, role: PlayerRole = "attack") {
  return findStrengthsAndOpportunities({
    lines: Array.from({ length: count }, () => line(overrides)),
    role,
    radar: radarOf(60),
    period: count === 0 ? null : period,
  });
}

describe("findStrengthsAndOpportunities", () => {
  it("explains each finding with its value, unit, sample and period", () => {
    const { opportunities } = analyze(5, { passesMade: 5, passAttempts: 10 });
    expect(opportunities.find((finding) => finding.metric === "passAccuracy")).toEqual({
      attribute: "pass",
      attributeScore: 60,
      metric: "passAccuracy",
      value: 0.5,
      unit: "ratio",
      sampleCount: 5,
      attempts: 50,
      period,
      priority: 0.8,
      recommendation: {
        code: "improve_pass_accuracy",
        role: "attack",
        metric: "passAccuracy",
        unit: "ratio",
        current: 0.5,
        target: 0.75,
      },
    });
  });

  it.each([
    [0, "missing_data"],
    [1, "insufficient_sample"],
    [4, "insufficient_sample"],
  ])("withholds the rating with %i appearances", (count, reason) => {
    const findings = analyze(count, { rating: 9 });
    expect(findings.strengths).toEqual([]);
    expect(findings.opportunities).toEqual([]);
    expect(findings.withheld).toContainEqual({
      attribute: "impact",
      metric: "averageRating",
      reason,
      observed: count,
      required: 5,
      requiredUnit: "ratings",
    });
  });

  it.each([5, 9, 10, 50])("classifies the rating with %i appearances", (count) => {
    expect(analyze(count, { rating: 7.5 }).strengths).toContainEqual(
      expect.objectContaining({ metric: "averageRating", value: 7.5, sampleCount: count }),
    );
  });

  it("needs ten attempts to judge a success rate", () => {
    const shots = (attempts: number) => {
      const { opportunities, withheld } = analyze(1, { goals: 0, shots: attempts });
      return {
        found: opportunities.some(({ metric }) => metric === "shotConversion"),
        withheld: withheld.find(({ metric }) => metric === "shotConversion"),
      };
    };
    expect(shots(9)).toMatchObject({
      found: false,
      withheld: { reason: "insufficient_sample", observed: 9, required: 10 },
    });
    expect(shots(10)).toEqual({ found: true, withheld: undefined });
  });

  it("separates 0/0 attempts from missing data", () => {
    const reasonOf = (overrides: Partial<PlayerMatchLine>) =>
      analyze(10, overrides).withheld.find(({ metric }) => metric === "passAccuracy")?.reason;
    expect(reasonOf({ passAttempts: 0, passesMade: 0 })).toBe("zero_denominator");
    expect(reasonOf(UNREPORTED)).toBe("missing_data");
  });

  it("finds nothing between both thresholds", () => {
    const { strengths, opportunities } = analyze(10, {
      rating: 7,
      passesMade: 8,
      passAttempts: 10,
    });
    const metrics = [...strengths, ...opportunities].map(({ metric }) => metric);
    expect(metrics).not.toContain("averageRating");
    expect(metrics).not.toContain("passAccuracy");
  });

  it("judges only what is relevant to the role", () => {
    const poorAttack = { goals: 0, shots: 10, tackleAttempts: 10, tacklesMade: 0, rating: 5 };
    const metricsOf = (role: PlayerRole) =>
      analyze(10, poorAttack, role).opportunities.map(({ metric }) => metric);
    // Severity × weight: 1, then 0.6, then 0.4.
    expect(metricsOf("attack")).toEqual([
      "shotConversion",
      "averageRating",
      "goalInvolvementsPerMatch",
    ]);
    expect(metricsOf("defense")).toEqual(["tackleSuccess", "averageRating"]);
    expect(metricsOf("unknown")).toEqual(["averageRating"]);
    expect(analyze(10, poorAttack, "goalkeeper").opportunities[0]?.recommendation.role).toBe(
      "goalkeeper",
    );
  });

  it("treats fewer red cards as better", () => {
    expect(analyze(5, { redCards: 0 }).strengths.map(({ metric }) => metric)).toContain(
      "redCardsPerMatch",
    );
    expect(analyze(5, { redCards: 1 }).opportunities.map(({ metric }) => metric)).toContain(
      "redCardsPerMatch",
    );
  });
});
