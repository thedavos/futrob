import { z } from "zod";
import { gameProfilePeriodFields, refineGameProfilePeriod } from "../game-data/profile-period.ts";

/**
 * Player Plus personal analysis of the recent EA window. It never describes official
 * competition statistics. Every endpoint answers 402 `analytics.player_insights_not_in_plan`
 * without an active Player Plus.
 */

const count = z.number().int().nonnegative();
const role = z.enum(["attack", "midfield", "defense", "goalkeeper", "unknown"]);
const outcome = z.enum(["win", "draw", "loss", "unknown"]);
const attribute = z.enum(["attack", "pass", "defense", "impact", "discipline"]);
const period = z.object({ from: z.string().datetime(), to: z.string().datetime() });

export const getMyPlayerInsightsQuerySchema = z
  .object({
    /** One of the actor's associated clubs; a club change is a different analysis. */
    externalClubId: z.string().trim().min(1),
    ...gameProfilePeriodFields,
  })
  .superRefine(refineGameProfilePeriod);

export const getMyTeammateComparisonParamsSchema = z.object({
  /** `teammateId` from the `chemistry.teammates` of the same club. */
  teammateId: z.string().trim().min(1),
});

const meanMetric = z.object({ value: z.number().nullable(), sampleCount: count });
const countMetric = z.object({
  total: z.number().nullable(),
  perMatch: z.number().nullable(),
  /** Appearances that reported the metric. */
  sampleCount: count,
});
/** `value` is a 0–1 fraction. `zero_denominator` is a reported 0/0, not 0 % or missing data. */
const ratioMetric = z.discriminatedUnion("state", [
  z.object({
    state: z.literal("available"),
    value: z.number(),
    made: z.number(),
    attempts: z.number(),
    sampleCount: count,
  }),
  z.object({
    state: z.literal("zero_denominator"),
    value: z.null(),
    made: z.number(),
    attempts: z.literal(0),
    sampleCount: count,
  }),
  z.object({
    state: z.literal("missing"),
    value: z.null(),
    made: z.null(),
    attempts: z.null(),
    sampleCount: z.literal(0),
  }),
]);
const matchRecord = z.object({
  wins: count,
  draws: count,
  losses: count,
  unknown: count,
  /** Wins over matches with a known outcome, 0–1. */
  winRate: z.number().nullable(),
});
/** Same 0–100 scale as the free radar; `null` when nothing behind it was reported. */
const radar = z.array(z.object({ attribute, score: z.number().min(0).max(100).nullable() }));

export const playerInsightsScopeSchema = z.object({
  requestedPeriod: period.nullable(),
  /** First and last appearance in the answer. */
  observedPeriod: period.nullable(),
  coverage: z.object({
    status: z.enum(["complete", "partial"]),
    gaps: z.array(z.enum(["provider_error", "missing_lineups", "starts_after_period"])),
    missingLineups: count,
    windowStartsAt: z.string().datetime().nullable(),
  }),
});

const findingMetric = z.enum([
  "averageRating",
  "passAccuracy",
  "shotConversion",
  "goalInvolvementsPerMatch",
  "tackleSuccess",
  "redCardsPerMatch",
]);
const findingUnit = z.enum(["rating", "ratio", "per_match"]);

/** Clients pick the ES/EN copy from `code` and `role`, and fill it with the other fields. */
export const playerRecommendationSchema = z.object({
  code: z.enum([
    "raise_average_rating",
    "improve_pass_accuracy",
    "improve_shot_conversion",
    "increase_goal_involvement",
    "improve_tackle_success",
    "avoid_red_cards",
    "maintain_strength",
  ]),
  role,
  metric: findingMetric,
  unit: findingUnit,
  current: z.number(),
  target: z.number(),
});

export const playerFindingSchema = z.object({
  attribute,
  attributeScore: z.number().min(0).max(100).nullable(),
  metric: findingMetric,
  value: z.number(),
  unit: findingUnit,
  sampleCount: count,
  attempts: z.number().nullable(),
  period,
  priority: z.number().min(0).max(1),
  recommendation: playerRecommendationSchema,
});

export const playerFindingsSchema = z.object({
  role,
  strengths: z.array(playerFindingSchema),
  opportunities: z.array(playerFindingSchema),
  withheld: z.array(
    z.object({
      attribute,
      metric: findingMetric,
      reason: z.enum(["insufficient_sample", "missing_data", "zero_denominator"]),
      observed: z.number().nonnegative(),
      required: z.number().int().positive(),
      requiredUnit: z.enum(["ratings", "attempts", "matches"]),
    }),
  ),
});

export const performanceReportSchema = z.object({
  matches: count,
  record: matchRecord,
  rating: meanMetric,
  goals: countMetric,
  assists: countMetric,
  mvps: countMetric,
  /** `providerKey` and `externalMatchId` open `/players/me/recent-matches/{…}/{…}`. */
  bestMatch: z
    .object({
      providerKey: z.enum(["ea-clubs", "manual", "screenshot-ocr"]),
      externalMatchId: z.string().min(1),
      occurredAt: z.string().datetime(),
      outcome,
      opponentName: z.string(),
      /** `null` when EA sent no score; `outcome` is then `unknown`, not a 0–0 draw. */
      goalsFor: z.number().nullable(),
      goalsAgainst: z.number().nullable(),
      rating: z.number(),
      goals: z.number().nullable(),
      assists: z.number().nullable(),
      isMvp: z.boolean().nullable(),
    })
    .nullable(),
  recommendation: playerRecommendationSchema.nullable(),
});

export const playerChemistrySchema = z.object({
  /** All appearances in the period, shared matches included. */
  baseline: z.object({
    includesSharedMatches: z.literal(true),
    matches: count,
    record: matchRecord,
    ownRating: meanMetric,
  }),
  /** Most shared matches first. */
  teammates: z.array(
    z.object({
      teammateId: z.string().min(1),
      displayName: z.string(),
      sharedMatches: z.number().int().positive(),
      lastSharedAt: z.string().datetime(),
      record: matchRecord,
      /** The actor's own rating in the shared matches. */
      ownRating: meanMetric,
    }),
  ),
  /** Descriptive association, not a cause. */
  bestPair: z.discriminatedUnion("status", [
    z.object({
      status: z.literal("ready"),
      teammateId: z.string().min(1),
      sharedMatches: z.number().int().positive(),
    }),
    z.object({
      status: z.literal("insufficient_sample"),
      requiredSharedMatches: z.number().int().positive(),
      mostSharedMatches: count,
    }),
  ]),
});

const observedStreak = z.object({
  length: count,
  from: z.string().datetime().nullable(),
  to: z.string().datetime().nullable(),
  /** It touches the start of the sample or a data gap, so it may have been longer. */
  atLeast: z.boolean(),
});
const streakSummary = z.object({
  /** `null` when missing data hides how the sample ends. */
  current: observedStreak.nullable(),
  longest: observedStreak.nullable(),
  sampleCount: count,
});

export const playerStreaksSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("unavailable"),
    reason: z.enum(["no_appearances", "incomplete_window"]),
  }),
  z.object({
    status: z.literal("ready"),
    scope: z.literal("recent_window"),
    appearances: count,
    wins: streakSummary,
    scoring: streakSummary,
    assisting: streakSummary,
  }),
]);

export const ratingConsistencySchema = z.discriminatedUnion("status", [
  z.object({
    status: z.enum(["insufficient_sample", "missing_data"]),
    sampleCount: count,
    required: z.number().int().positive(),
  }),
  z.object({
    status: z.literal("ready"),
    formula: z.literal("population_standard_deviation"),
    /** Rating points; lower is steadier. */
    deviation: z.number().nonnegative(),
    mean: z.number(),
    lowest: z.number(),
    highest: z.number(),
    sampleCount: count,
    required: z.number().int().positive(),
  }),
]);

export const getMyPlayerInsightsResponseSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("needs_club") }),
  z.object({ status: z.literal("needs_game_account") }),
  z.object({
    status: z.literal("ready"),
    scope: playerInsightsScopeSchema,
    radar,
    report: performanceReportSchema,
    findings: playerFindingsSchema,
    chemistry: playerChemistrySchema,
    streaks: playerStreaksSchema,
    consistency: ratingConsistencySchema,
  }),
]);

export const comparedPlayerSchema = z.object({
  displayName: z.string(),
  position: z.string().nullable(),
  role,
  stats: z.object({
    rating: meanMetric,
    goals: countMetric,
    assists: countMetric,
    mvps: countMetric,
    shots: countMetric,
    passesMade: countMetric,
    tacklesMade: countMetric,
    saves: countMetric,
    passAccuracy: ratioMetric,
    shotConversion: ratioMetric,
    tackleSuccess: ratioMetric,
  }),
  radar,
});

export const getMyTeammateComparisonResponseSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("needs_club") }),
  z.object({ status: z.literal("needs_game_account") }),
  /**
   * Nobody with that id shared an observed match with the actor in the selected club and
   * period. With `scope.coverage` partial, a shared match may be missing from the window.
   */
  z.object({ status: z.literal("teammate_not_found"), scope: playerInsightsScopeSchema }),
  z.object({
    status: z.literal("ready"),
    scope: playerInsightsScopeSchema,
    teammateId: z.string().min(1),
    sharedMatches: z.number().int().positive(),
    sharedPeriod: period,
    record: matchRecord,
    /** Keys of `stats` to show besides the common ones, by either player's role. */
    roleMetrics: z.array(z.enum(["shots", "passesMade", "tacklesMade", "saves", "tackleSuccess"])),
    player: comparedPlayerSchema,
    teammate: comparedPlayerSchema,
  }),
]);

const futrobRatingFormula = z.object({
  id: z.literal("futrob-rating-v1"),
  source: z.literal("futrob"),
  min: z.literal(0),
  max: z.literal(99),
  role,
  weights: z.object({
    attack: z.number(),
    pass: z.number(),
    defense: z.number(),
    impact: z.number(),
    discipline: z.number(),
  }),
});

/** Strict on purpose: a field added to the card must be reviewed as public before it ships. */
export const playerCardSchema = z.strictObject({
  gamertag: z.string().min(1),
  club: z.strictObject({
    name: z.string(),
    crestUrl: z.string().url().nullable(),
    initials: z.string(),
  }),
  position: z.string().nullable(),
  role,
  attributes: radar,
  /** `round(99 × Σ(weight × attribute score) ÷ 100)`. A Futrob rating, not an EA one. */
  futrobRating: z.discriminatedUnion("status", [
    z.strictObject({
      status: z.literal("ready"),
      value: z.number().int().min(0).max(99),
      formula: futrobRatingFormula,
    }),
    z.strictObject({
      status: z.literal("unavailable"),
      missingAttributes: z.array(attribute),
      formula: futrobRatingFormula,
    }),
  ]),
  /** Real sample size behind the card. */
  matches: count,
  goals: countMetric,
  assists: countMetric,
  period: period.nullable(),
});

export const getMyPlayerCardResponseSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("needs_club") }),
  z.object({ status: z.literal("needs_game_account") }),
  z.object({
    status: z.literal("ready"),
    scope: playerInsightsScopeSchema,
    card: playerCardSchema,
  }),
]);

export type GetMyPlayerInsightsQuery = z.infer<typeof getMyPlayerInsightsQuerySchema>;
export type GetMyPlayerInsightsQueryInput = z.input<typeof getMyPlayerInsightsQuerySchema>;
export type GetMyTeammateComparisonParams = z.infer<typeof getMyTeammateComparisonParamsSchema>;
export type GetMyPlayerInsightsResponse = z.infer<typeof getMyPlayerInsightsResponseSchema>;
export type GetMyTeammateComparisonResponse = z.infer<typeof getMyTeammateComparisonResponseSchema>;
export type GetMyPlayerCardResponse = z.infer<typeof getMyPlayerCardResponseSchema>;
export type PlayerInsightsScopeDto = z.infer<typeof playerInsightsScopeSchema>;
export type PlayerFindingDto = z.infer<typeof playerFindingSchema>;
export type PlayerRecommendationDto = z.infer<typeof playerRecommendationSchema>;
export type PlayerCardDto = z.infer<typeof playerCardSchema>;
export type ComparedPlayerDto = z.infer<typeof comparedPlayerSchema>;
