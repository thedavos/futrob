import type {
  PlayerMatchLine,
  PlayerRole,
  RadarAttribute,
  RadarAttributeKey,
} from "../entities/player-match.ts";
import {
  compareText,
  countGoalInvolvements,
  countStat,
  meanRating,
  ratioOf,
  type CountMetric,
  type ObservedPeriod,
  type RatioMetric,
} from "./player-metrics.ts";

/** Valid ratings (or appearances, for per-match metrics) needed before classifying a player. */
export const MIN_CONSISTENCY_RATINGS = 5;
/** Attempts needed before classifying a success rate. */
export const MIN_RATE_ATTEMPTS = 10;

export type FindingMetric =
  | "averageRating"
  | "passAccuracy"
  | "shotConversion"
  | "goalInvolvementsPerMatch"
  | "tackleSuccess"
  | "redCardsPerMatch";

/** `ratio` is a 0–1 fraction; clients multiply by 100 to show a percentage. */
export type FindingUnit = "rating" | "ratio" | "per_match";

export type RecommendationCode =
  | "raise_average_rating"
  | "improve_pass_accuracy"
  | "improve_shot_conversion"
  | "increase_goal_involvement"
  | "improve_tackle_success"
  | "avoid_red_cards"
  | "maintain_strength";

/** Everything the ES/EN copy needs. `role` selects the variant of each `code`. */
export interface PlayerRecommendation {
  readonly code: RecommendationCode;
  readonly role: PlayerRole;
  readonly metric: FindingMetric;
  readonly unit: FindingUnit;
  readonly current: number;
  /** The value that leaves the opportunity band, or keeps the strength. */
  readonly target: number;
}

export interface PlayerFinding {
  readonly attribute: RadarAttributeKey;
  readonly attributeScore: number | null;
  readonly metric: FindingMetric;
  readonly value: number;
  readonly unit: FindingUnit;
  readonly sampleCount: number;
  /** Attempts behind a ratio; `null` for metrics that are not ratios. */
  readonly attempts: number | null;
  readonly period: ObservedPeriod;
  /** 0–1: distance past the threshold multiplied by the role weight. Orders the findings. */
  readonly priority: number;
  readonly recommendation: PlayerRecommendation;
}

export interface WithheldFinding {
  readonly attribute: RadarAttributeKey;
  readonly metric: FindingMetric;
  readonly reason: "insufficient_sample" | "missing_data" | "zero_denominator";
  readonly observed: number;
  readonly required: number;
  readonly requiredUnit: "ratings" | "attempts" | "matches";
}

export interface PlayerFindings {
  readonly role: PlayerRole;
  readonly strengths: readonly PlayerFinding[];
  readonly opportunities: readonly PlayerFinding[];
  /** Metrics relevant to the role that could not be classified, and why. */
  readonly withheld: readonly WithheldFinding[];
}

type Measurement =
  | {
      readonly state: "available";
      readonly value: number;
      readonly sampleCount: number;
      readonly attempts: number | null;
      readonly observed: number;
    }
  | { readonly state: "missing_data" | "zero_denominator" };

interface FindingRule {
  readonly metric: FindingMetric;
  readonly attribute: RadarAttributeKey;
  readonly unit: FindingUnit;
  readonly required: number;
  readonly requiredUnit: WithheldFinding["requiredUnit"];
  readonly better: "higher" | "lower";
  /** Inclusive: a value this good is a strength. */
  readonly strengthAt: number;
  /** Exclusive: a value worse than this is an opportunity. */
  readonly opportunityPast: number;
  /** Distance past a threshold that counts as the maximum severity. */
  readonly span: number;
  /** 0 leaves the metric out for that role. */
  readonly weights: Readonly<Record<PlayerRole, number>>;
  readonly code: Exclude<RecommendationCode, "maintain_strength">;
  readonly measure: (lines: readonly PlayerMatchLine[]) => Measurement;
}

/**
 * Thresholds and role weights behind every finding. They are Futrob editorial defaults, not
 * percentiles against other players. Values between both thresholds produce no finding.
 *
 * | Metric                   | Strength | Opportunity | Minimum     | ATT | MID | DEF | GK | Unknown |
 * | ------------------------ | -------- | ----------- | ----------- | --- | --- | --- | -- | ------- |
 * | averageRating            | ≥ 7.5    | < 6.5       | 5 ratings   | 1   | 1   | 1   | 1  | 1       |
 * | passAccuracy             | ≥ 0.85   | < 0.75      | 10 attempts | .8  | 1   | .9  | .7 | .8      |
 * | shotConversion           | ≥ 0.30   | < 0.15      | 10 attempts | 1   | .7  | 0   | 0  | 0       |
 * | goalInvolvementsPerMatch | ≥ 1      | < 0.4       | 5 matches   | 1   | .8  | 0   | 0  | 0       |
 * | tackleSuccess            | ≥ 0.40   | < 0.20      | 10 attempts | 0   | .7  | 1   | 0  | 0       |
 * | redCardsPerMatch         | 0        | > 0.10      | 5 matches   | .6  | .6  | .6  | .6 | .6      |
 */
export const FINDING_RULES: readonly FindingRule[] = [
  {
    metric: "averageRating",
    attribute: "impact",
    unit: "rating",
    required: MIN_CONSISTENCY_RATINGS,
    requiredUnit: "ratings",
    better: "higher",
    strengthAt: 7.5,
    opportunityPast: 6.5,
    span: 2.5,
    weights: { attack: 1, midfield: 1, defense: 1, goalkeeper: 1, unknown: 1 },
    code: "raise_average_rating",
    measure: (lines) => {
      const { value, sampleCount } = meanRating(lines);
      return value === null
        ? { state: "missing_data" }
        : { state: "available", value, sampleCount, attempts: null, observed: sampleCount };
    },
  },
  {
    metric: "passAccuracy",
    attribute: "pass",
    unit: "ratio",
    required: MIN_RATE_ATTEMPTS,
    requiredUnit: "attempts",
    better: "higher",
    strengthAt: 0.85,
    opportunityPast: 0.75,
    span: 0.25,
    weights: { attack: 0.8, midfield: 1, defense: 0.9, goalkeeper: 0.7, unknown: 0.8 },
    code: "improve_pass_accuracy",
    measure: (lines) => fromRatio(ratioOf(lines, "passesMade", "passAttempts")),
  },
  {
    metric: "shotConversion",
    attribute: "attack",
    unit: "ratio",
    required: MIN_RATE_ATTEMPTS,
    requiredUnit: "attempts",
    better: "higher",
    strengthAt: 0.3,
    opportunityPast: 0.15,
    span: 0.15,
    weights: { attack: 1, midfield: 0.7, defense: 0, goalkeeper: 0, unknown: 0 },
    code: "improve_shot_conversion",
    measure: (lines) => fromRatio(ratioOf(lines, "goals", "shots")),
  },
  {
    metric: "goalInvolvementsPerMatch",
    attribute: "attack",
    unit: "per_match",
    required: MIN_CONSISTENCY_RATINGS,
    requiredUnit: "matches",
    better: "higher",
    strengthAt: 1,
    opportunityPast: 0.4,
    span: 1,
    weights: { attack: 1, midfield: 0.8, defense: 0, goalkeeper: 0, unknown: 0 },
    code: "increase_goal_involvement",
    measure: (lines) => fromCount(countGoalInvolvements(lines)),
  },
  {
    metric: "tackleSuccess",
    attribute: "defense",
    unit: "ratio",
    required: MIN_RATE_ATTEMPTS,
    requiredUnit: "attempts",
    better: "higher",
    strengthAt: 0.4,
    opportunityPast: 0.2,
    span: 0.2,
    weights: { attack: 0, midfield: 0.7, defense: 1, goalkeeper: 0, unknown: 0 },
    code: "improve_tackle_success",
    measure: (lines) => fromRatio(ratioOf(lines, "tacklesMade", "tackleAttempts")),
  },
  {
    metric: "redCardsPerMatch",
    attribute: "discipline",
    unit: "per_match",
    required: MIN_CONSISTENCY_RATINGS,
    requiredUnit: "matches",
    better: "lower",
    strengthAt: 0,
    opportunityPast: 0.1,
    span: 0.25,
    weights: { attack: 0.6, midfield: 0.6, defense: 0.6, goalkeeper: 0.6, unknown: 0.6 },
    code: "avoid_red_cards",
    measure: (lines) => fromCount(countStat(lines, "redCards")),
  },
];

export function findStrengthsAndOpportunities(input: {
  readonly lines: readonly PlayerMatchLine[];
  readonly role: PlayerRole;
  readonly radar: readonly RadarAttribute[];
  readonly period: ObservedPeriod | null;
}): PlayerFindings {
  const strengths: PlayerFinding[] = [];
  const opportunities: PlayerFinding[] = [];
  const withheld: WithheldFinding[] = [];

  for (const rule of FINDING_RULES) {
    const weight = rule.weights[input.role];
    if (weight === 0) continue;
    const measured = rule.measure(input.lines);
    const { attribute, metric, unit, required, requiredUnit } = rule;
    if (measured.state !== "available") {
      const reason = measured.state;
      withheld.push({ attribute, metric, reason, observed: 0, required, requiredUnit });
      continue;
    }
    if (measured.observed < required || !input.period) {
      withheld.push({
        attribute,
        metric,
        reason: "insufficient_sample",
        observed: measured.observed,
        required,
        requiredUnit,
      });
      continue;
    }

    const { value, sampleCount, attempts } = measured;
    const direction = rule.better === "higher" ? 1 : -1;
    const isStrength = (value - rule.strengthAt) * direction >= 0;
    const isOpportunity = (value - rule.opportunityPast) * direction < 0;
    if (!isStrength && !isOpportunity) continue;
    const target = isStrength ? rule.strengthAt : rule.opportunityPast;
    (isStrength ? strengths : opportunities).push({
      attribute,
      attributeScore: input.radar.find((item) => item.attribute === attribute)?.score ?? null,
      metric,
      value,
      unit,
      sampleCount,
      attempts,
      period: input.period,
      priority: Math.min(1, Math.abs(value - target) / rule.span) * weight,
      recommendation: {
        code: isStrength ? "maintain_strength" : rule.code,
        role: input.role,
        metric,
        unit,
        current: value,
        target,
      },
    });
  }

  strengths.sort(byPriority);
  opportunities.sort(byPriority);
  return { role: input.role, strengths, opportunities, withheld };
}

function byPriority(left: PlayerFinding, right: PlayerFinding): number {
  return right.priority - left.priority || compareText(left.metric, right.metric);
}

function fromRatio(ratio: RatioMetric): Measurement {
  switch (ratio.state) {
    case "missing":
      return { state: "missing_data" };
    case "zero_denominator":
      return { state: "zero_denominator" };
    case "available":
      return { ...ratio, observed: ratio.attempts };
    default: {
      const _exhaustive: never = ratio;
      return _exhaustive;
    }
  }
}

function fromCount({ perMatch, sampleCount }: CountMetric): Measurement {
  return perMatch === null
    ? { state: "missing_data" }
    : {
        state: "available",
        value: perMatch,
        sampleCount,
        attempts: null,
        observed: sampleCount,
      };
}
