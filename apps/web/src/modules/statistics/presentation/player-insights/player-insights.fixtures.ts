import type {
  ComparedPlayerDto,
  GetMyPlayerCardResponse,
  GetMyPlayerInsightsResponse,
  GetMyTeammateComparisonResponse,
  PlayerCardDto,
  PlayerFindingDto,
  PlayerInsightsScopeDto,
} from "@futrob/api-contracts";

type ReadyInsights = Extract<GetMyPlayerInsightsResponse, { status: "ready" }>;
type ReadyComparison = Extract<GetMyTeammateComparisonResponse, { status: "ready" }>;
type ReadyCard = Extract<GetMyPlayerCardResponse, { status: "ready" }>;

const period = { from: "2026-08-02T18:00:00.000Z", to: "2026-08-30T18:00:00.000Z" };

export const COMPLETE_SCOPE: PlayerInsightsScopeDto = {
  requestedPeriod: { from: "2026-08-01T12:00:00.000Z", to: "2026-08-31T12:00:00.000Z" },
  observedPeriod: period,
  coverage: { status: "complete", gaps: [], missingLineups: 0, windowStartsAt: period.from },
};
export const PARTIAL_SCOPE: PlayerInsightsScopeDto = {
  ...COMPLETE_SCOPE,
  coverage: {
    status: "partial",
    gaps: ["provider_error", "missing_lineups", "starts_after_period"],
    missingLineups: 2,
    windowStartsAt: "2026-08-10T18:00:00.000Z",
  },
};

const record = (wins: number, draws: number, losses: number, unknown = 0) => ({
  wins,
  draws,
  losses,
  unknown,
  winRate: wins + draws + losses === 0 ? null : wins / (wins + draws + losses),
});

function finding(
  value: Pick<PlayerFindingDto, "attribute" | "metric" | "value" | "unit" | "attempts"> & {
    readonly code: PlayerFindingDto["recommendation"]["code"];
    readonly target: number;
  },
): PlayerFindingDto {
  const { code, target, ...rest } = value;
  return {
    ...rest,
    attributeScore: 68,
    sampleCount: 12,
    period,
    priority: 0.5,
    recommendation: {
      code,
      target,
      role: "attack",
      metric: value.metric,
      unit: value.unit,
      current: value.value,
    },
  };
}

const passing = finding({
  attribute: "pass",
  metric: "passAccuracy",
  value: 0.71,
  unit: "ratio",
  attempts: 210,
  code: "improve_pass_accuracy",
  target: 0.75,
});

export function insightsFixture(overrides: Partial<ReadyInsights> = {}): ReadyInsights {
  const mate = (
    teammateId: string,
    displayName: string,
    sharedMatches: number,
    wins: number,
    rating: number | null,
  ): ReadyInsights["chemistry"]["teammates"][number] => ({
    teammateId,
    displayName,
    sharedMatches,
    lastSharedAt: period.to,
    record: record(wins, 1, sharedMatches - wins - 1),
    ownRating: { value: rating, sampleCount: rating === null ? 0 : sharedMatches },
  });
  return {
    status: "ready",
    scope: COMPLETE_SCOPE,
    radar: cardFixture().attributes,
    report: {
      matches: 12,
      record: record(6, 2, 3, 1),
      rating: { value: 7.42, sampleCount: 12 },
      goals: { total: 9, perMatch: 0.75, sampleCount: 12 },
      assists: { total: 0, perMatch: 0, sampleCount: 12 },
      mvps: { total: 2, perMatch: 0.17, sampleCount: 12 },
      bestMatch: {
        providerKey: "ea-clubs",
        externalMatchId: "ea-77",
        occurredAt: "2026-08-20T18:00:00.000Z",
        outcome: "win",
        opponentName: "Night Owls",
        goalsFor: 4,
        goalsAgainst: 1,
        rating: 9.3,
        goals: 3,
        assists: 1,
        isMvp: true,
      },
      recommendation: passing.recommendation,
    },
    findings: {
      role: "attack",
      strengths: [
        finding({
          attribute: "attack",
          metric: "shotConversion",
          value: 0.36,
          unit: "ratio",
          attempts: 25,
          code: "maintain_strength",
          target: 0.3,
        }),
      ],
      opportunities: [passing],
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
        matches: 12,
        record: record(6, 2, 3, 1),
        ownRating: { value: 7.42, sampleCount: 12 },
      },
      teammates: [
        mate("mate-1", "Lucho10", 9, 6, 7.9),
        mate("mate-2", "ElMuro_4", 7, 3, 7.1),
        mate("mate-3", "Guantes99", 3, 1, null),
      ],
      bestPair: { status: "ready", teammateId: "mate-1", sharedMatches: 9 },
    },
    streaks: {
      status: "ready",
      scope: "recent_window",
      appearances: 12,
      wins: {
        current: { length: 3, from: "2026-08-24T18:00:00.000Z", to: period.to, atLeast: false },
        longest: { length: 4, from: period.from, to: "2026-08-08T18:00:00.000Z", atLeast: true },
        sampleCount: 11,
      },
      scoring: {
        current: { length: 0, from: null, to: null, atLeast: false },
        longest: {
          length: 2,
          from: "2026-08-18T18:00:00.000Z",
          to: "2026-08-20T18:00:00.000Z",
          atLeast: false,
        },
        sampleCount: 12,
      },
      assisting: { current: null, longest: null, sampleCount: 0 },
    },
    consistency: {
      status: "ready",
      formula: "population_standard_deviation",
      deviation: 0.62,
      mean: 7.42,
      lowest: 6.1,
      highest: 9.3,
      sampleCount: 12,
      required: 5,
    },
    ...overrides,
  };
}

function compared(displayName: string, rating: number, scores: readonly (number | null)[]) {
  const sampleCount = 9;
  const per = (total: number, sample = sampleCount) => ({
    total,
    perMatch: total / sample,
    sampleCount: sample,
  });
  const [attack = null, pass = null, defense = null, impact = null, discipline = null] = scores;
  return {
    displayName,
    position: "forward",
    role: "attack",
    stats: {
      rating: { value: rating, sampleCount },
      goals: per(7),
      assists: per(4),
      mvps: per(2),
      shots: per(20, 6),
      passesMade: per(150),
      tacklesMade: per(9),
      saves: per(0),
      passAccuracy: { state: "available", value: 0.75, made: 150, attempts: 200, sampleCount },
      shotConversion: {
        state: "zero_denominator",
        value: null,
        made: 0,
        attempts: 0,
        sampleCount: 6,
      },
      tackleSuccess: { state: "missing", value: null, made: null, attempts: null, sampleCount: 0 },
    },
    radar: [
      { attribute: "attack", score: attack },
      { attribute: "pass", score: pass },
      { attribute: "defense", score: defense },
      { attribute: "impact", score: impact },
      { attribute: "discipline", score: discipline },
    ],
  } satisfies ComparedPlayerDto;
}

export function teammateComparisonFixture(
  overrides: Partial<ReadyComparison> = {},
): ReadyComparison {
  return {
    status: "ready",
    scope: COMPLETE_SCOPE,
    teammateId: "mate-1",
    sharedMatches: 9,
    sharedPeriod: period,
    record: record(6, 1, 2),
    roleMetrics: ["shots", "tackleSuccess"],
    player: compared("davos282", 7.9, [72, 68, 41, 74, 90]),
    teammate: compared("Lucho10", 7.3, [55, 81, 60, 66, null]),
    ...overrides,
  };
}

export function cardFixture(overrides: Partial<PlayerCardDto> = {}): PlayerCardDto {
  return {
    gamertag: "davos282",
    club: { name: "Cuervos FC1", crestUrl: null, initials: "CF" },
    position: "forward",
    role: "attack",
    attributes: [
      { attribute: "attack", score: 72 },
      { attribute: "pass", score: 68 },
      { attribute: "defense", score: 41 },
      { attribute: "impact", score: 74 },
      { attribute: "discipline", score: 90 },
    ],
    futrobRating: { status: "ready", value: 71, formula: FORMULA },
    matches: 12,
    goals: { total: 9, perMatch: 0.75, sampleCount: 12 },
    assists: { total: 0, perMatch: 0, sampleCount: 12 },
    period,
    ...overrides,
  };
}

export const FORMULA: PlayerCardDto["futrobRating"]["formula"] = {
  id: "futrob-rating-v1",
  source: "futrob",
  min: 0,
  max: 99,
  role: "attack",
  weights: { attack: 0.4, pass: 0.15, defense: 0.05, impact: 0.3, discipline: 0.1 },
};

export function cardResponseFixture(overrides: Partial<PlayerCardDto> = {}): ReadyCard {
  return { status: "ready", scope: COMPLETE_SCOPE, card: cardFixture(overrides) };
}
