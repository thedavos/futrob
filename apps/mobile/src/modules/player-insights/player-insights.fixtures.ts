import type {
  ComparedPlayerDto,
  GetMyPlayerCardResponse,
  PlayerInsightsScopeDto,
} from "@futrob/api-contracts";
import type { FormComparison } from "./form-panel";
import type { ReadyInsights, ReadyTeammateComparison } from "./player-insights-types";

const from = "2026-09-01T12:00:00.000Z";
const to = "2026-09-10T12:00:00.000Z";
const period = { from, to };

export const completeScope: PlayerInsightsScopeDto = {
  requestedPeriod: null,
  observedPeriod: period,
  coverage: { status: "complete", gaps: [], missingLineups: 0, windowStartsAt: from },
};

export const partialScope: PlayerInsightsScopeDto = {
  requestedPeriod: period,
  observedPeriod: null,
  coverage: {
    status: "partial",
    gaps: ["missing_lineups", "starts_after_period"],
    missingLineups: 2,
    windowStartsAt: "2026-09-05T12:00:00.000Z",
  },
};

const radar = (scores: readonly (number | null)[]): ComparedPlayerDto["radar"] =>
  (["attack", "pass", "defense", "impact", "discipline"] as const).map((attribute, index) => ({
    attribute,
    score: scores[index] ?? null,
  }));

const record = { wins: 5, draws: 1, losses: 2, unknown: 0, winRate: 0.625 };
const count = (total: number, sampleCount = 8) => ({
  total,
  perMatch: total / sampleCount,
  sampleCount,
});

export const comparison = {
  status: "ready",
  current: { rating: 7.4, goals: 0.8, assists: 0.4, accuracy: 0.8 },
  previous: { rating: 7, goals: 1, assists: 0.4, accuracy: 0.7 },
  delta: { rating: 0.4, goals: -0.2, assists: 0, accuracyPoints: 10 },
  roles: [
    { role: "attack", count: 8, rating: 7.3 },
    { role: "unknown", count: 2, rating: null },
  ],
} satisfies FormComparison;

export const insights: ReadyInsights = {
  status: "ready",
  scope: completeScope,
  radar: radar([80, 70, 40, 75, 90]),
  report: {
    matches: 8,
    record,
    rating: { value: 7.2, sampleCount: 8 },
    goals: count(6),
    assists: count(3, 6),
    mvps: count(2),
    bestMatch: {
      providerKey: "ea-clubs",
      externalMatchId: "ea-1",
      occurredAt: to,
      outcome: "win",
      opponentName: "MADERAS FC",
      goalsFor: 6,
      goalsAgainst: 0,
      rating: 9.4,
      goals: 2,
      assists: 1,
      isMvp: true,
    },
    recommendation: {
      code: "improve_pass_accuracy",
      role: "attack",
      metric: "passAccuracy",
      unit: "ratio",
      current: 0.7,
      target: 0.75,
    },
  },
  findings: {
    role: "attack",
    strengths: [
      {
        attribute: "attack",
        attributeScore: 80,
        metric: "shotConversion",
        value: 0.375,
        unit: "ratio",
        sampleCount: 8,
        attempts: 16,
        period,
        priority: 0.5,
        recommendation: {
          code: "maintain_strength",
          role: "attack",
          metric: "shotConversion",
          unit: "ratio",
          current: 0.375,
          target: 0.3,
        },
      },
    ],
    opportunities: [],
    withheld: [
      {
        attribute: "discipline",
        metric: "redCardsPerMatch",
        reason: "missing_data",
        observed: 0,
        required: 5,
        requiredUnit: "matches",
      },
    ],
  },
  chemistry: {
    baseline: {
      includesSharedMatches: true,
      matches: 8,
      record,
      ownRating: { value: 7.2, sampleCount: 8 },
    },
    teammates: [
      {
        teammateId: "mate-1",
        displayName: "Lucho10",
        sharedMatches: 6,
        lastSharedAt: to,
        record: { wins: 5, draws: 0, losses: 1, unknown: 0, winRate: 5 / 6 },
        ownRating: { value: 7.8, sampleCount: 6 },
      },
      {
        teammateId: "mate-2",
        displayName: "Rama",
        sharedMatches: 2,
        lastSharedAt: to,
        record: { wins: 0, draws: 1, losses: 1, unknown: 0, winRate: 0 },
        ownRating: { value: null, sampleCount: 0 },
      },
    ],
    bestPair: { status: "ready", teammateId: "mate-1", sharedMatches: 6 },
  },
  streaks: {
    status: "ready",
    scope: "recent_window",
    appearances: 8,
    wins: {
      current: { length: 2, from: "2026-09-08T12:00:00.000Z", to, atLeast: false },
      longest: { length: 3, from, to: "2026-09-04T12:00:00.000Z", atLeast: true },
      sampleCount: 8,
    },
    scoring: {
      current: { length: 0, from: null, to: null, atLeast: false },
      longest: { length: 1, from, to: from, atLeast: false },
      sampleCount: 8,
    },
    assisting: { current: null, longest: null, sampleCount: 0 },
  },
  consistency: { status: "insufficient_sample", sampleCount: 3, required: 5 },
};

const stats: ComparedPlayerDto["stats"] = {
  rating: { value: 7.8, sampleCount: 6 },
  goals: count(3, 6),
  assists: count(3, 6),
  mvps: count(2, 6),
  shots: count(12, 6),
  passesMade: count(60, 6),
  tacklesMade: count(6, 6),
  saves: { total: null, perMatch: null, sampleCount: 0 },
  passAccuracy: { state: "available", value: 0.8, made: 32, attempts: 40, sampleCount: 4 },
  shotConversion: {
    state: "zero_denominator",
    value: null,
    made: 0,
    attempts: 0,
    sampleCount: 6,
  },
  tackleSuccess: { state: "missing", value: null, made: null, attempts: null, sampleCount: 0 },
};

export const teammateComparison: ReadyTeammateComparison = {
  status: "ready",
  scope: completeScope,
  teammateId: "mate-1",
  sharedMatches: 6,
  sharedPeriod: period,
  record: { wins: 5, draws: 0, losses: 1, unknown: 0, winRate: 5 / 6 },
  roleMetrics: ["saves"],
  player: {
    displayName: "davos282",
    position: "ST",
    role: "attack",
    stats,
    radar: radar([80, 70, 40, 75, 90]),
  },
  teammate: {
    displayName: "Lucho10",
    position: "CM",
    role: "midfield",
    stats: { ...stats, rating: { value: 7.1, sampleCount: 6 } },
    radar: radar([60, 85, 55, 70, 95]),
  },
};

export const cardResponse: Extract<GetMyPlayerCardResponse, { status: "ready" }> = {
  status: "ready",
  scope: completeScope,
  card: {
    gamertag: "davos282",
    club: { name: "Cuervos FC1", crestUrl: null, initials: "CF" },
    position: "ST",
    role: "attack",
    attributes: radar([80, 70, 40, 75, 90]),
    futrobRating: {
      status: "ready",
      value: 74,
      formula: {
        id: "futrob-rating-v1",
        source: "futrob",
        min: 0,
        max: 99,
        role: "attack",
        weights: { attack: 0.4, pass: 0.15, defense: 0.05, impact: 0.3, discipline: 0.1 },
      },
    },
    matches: 8,
    goals: count(6),
    assists: count(3, 6),
    period,
  },
};
