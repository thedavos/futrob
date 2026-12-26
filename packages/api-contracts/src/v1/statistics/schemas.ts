import { z } from "zod";
import { cursorPaginationLimitSchema, cursorTokenSchema } from "../pagination.ts";
import { statisticsDataSourceSchema, unavailableMetricsSchema } from "./data-source.schemas.ts";

export const playerStatisticMetricSchema = z.enum([
  "goals",
  "assists",
  "shots",
  "passAttempts",
  "passesMade",
  "tackleAttempts",
  "tacklesMade",
  "saves",
  "yellowCards",
  "redCards",
  "mvpAwards",
  "rating",
]);

export const playerStatisticTotalsSchema = z.record(playerStatisticMetricSchema, z.number());
export const playerStatisticRatesSchema = z.record(
  playerStatisticMetricSchema,
  z.number().nullable(),
);
export const playerStatisticPartialFlagsSchema = z.record(
  z.union([playerStatisticMetricSchema, z.literal("minutes")]),
  z.boolean(),
);
/**
 * Team stat payloads are a standalone contract (not aliases of the player
 * schemas): team aggregates persist to their own jsonb columns and must be
 * free to diverge — e.g. minutes semantics or new team-only metrics — without
 * touching the player wire format.
 */
export const teamStatisticTotalsSchema = z.record(playerStatisticMetricSchema, z.number());
export const teamStatisticRatesSchema = z.record(
  playerStatisticMetricSchema,
  z.number().nullable(),
);
export const teamStatisticPartialFlagsSchema = z.record(
  z.union([playerStatisticMetricSchema, z.literal("minutes")]),
  z.boolean(),
);

export const playerPersonalStatsSchema = z.object({
  playerProfileId: z.string().min(1),
  matchesPlayed: z.number().int().nonnegative(),
  minutes: z.number().nonnegative(),
  totals: playerStatisticTotalsSchema,
  averages: playerStatisticRatesSchema,
  per90: playerStatisticRatesSchema,
  partial: playerStatisticPartialFlagsSchema,
  /** Metrics no match behind these figures measured. Absent from an older API. */
  unavailableMetrics: unavailableMetricsSchema.optional(),
  sourceRevisionMax: z.number().int().nonnegative(),
  updatedAt: z.string().datetime(),
});

export type PlayerPersonalStatsDto = z.infer<typeof playerPersonalStatsSchema>;

export const getMyStatisticsResponseSchema = z.object({
  statistics: playerPersonalStatsSchema.nullable(),
});

export type GetMyStatisticsResponse = z.infer<typeof getMyStatisticsResponseSchema>;

const personalStatisticsFilters = {
  competitionId: z.string().trim().min(1).optional(),
  teamId: z.string().trim().min(1).optional(),
  gameEdition: z.string().trim().min(1).max(40).optional(),
  platform: z.string().trim().min(1).max(40).optional(),
  position: z.string().trim().min(1).max(80).optional(),
} as const;

export const getMyStatisticsQuerySchema = z.object(personalStatisticsFilters);

export type GetMyStatisticsQuery = z.infer<typeof getMyStatisticsQuerySchema>;

export const playerMatchContributionSchema = z.object({
  id: z.string().min(1),
  officialResultId: z.string().min(1),
  revision: z.number().int().positive(),
  encounterId: z.string().min(1),
  competitionId: z.string().min(1),
  organizationId: z.string().min(1),
  officialSlot: z.union([z.literal(1), z.literal(2)]),
  teamId: z.string().min(1).nullable(),
  correlationStatus: z.enum(["matched", "unmatched", "ambiguous"]),
  /**
   * `manual`: typed in by the captains or the organizer, so EA-only figures are null and
   * `displayName` is an id. Absent from an older API: read `provider`.
   */
  source: z.enum(["provider", "manual"]).optional(),
  externalPlayerId: z.string().min(1),
  displayName: z.string().min(1),
  externalClubId: z.string().min(1),
  platform: z.string().min(1),
  gameEdition: z.string().min(1),
  position: z.string().nullable(),
  minutesPlayed: z.number().nullable(),
  goals: z.number().nullable(),
  assists: z.number().nullable(),
  shots: z.number().nullable(),
  passAttempts: z.number().nullable(),
  passesMade: z.number().nullable(),
  tackleAttempts: z.number().nullable(),
  tacklesMade: z.number().nullable(),
  saves: z.number().nullable(),
  yellowCards: z.number().nullable(),
  redCards: z.number().nullable(),
  isMvp: z.boolean().nullable(),
  rating: z.number().nullable(),
});

export type PlayerMatchContributionDto = z.infer<typeof playerMatchContributionSchema>;

export const getMyMatchesQuerySchema = z.object({
  ...personalStatisticsFilters,
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export type GetMyMatchesQuery = z.infer<typeof getMyMatchesQuerySchema>;

export const getMyMatchesResponseSchema = z.object({
  matches: z.array(playerMatchContributionSchema),
  nextCursor: z.string().nullable(),
});

export type GetMyMatchesResponse = z.infer<typeof getMyMatchesResponseSchema>;

export const standingFormResultSchema = z.enum(["win", "draw", "loss"]);

/** Latest official results, oldest first. */
export const standingFormSchema = z.array(standingFormResultSchema).max(5);

export const swissProgressSchema = z.object({
  roundsTotal: z.number().int().nonnegative(),
  roundsCompleted: z.number().int().nonnegative(),
  currentRound: z.number().int().positive().nullable(),
  isFinal: z.boolean(),
});

export type SwissProgressDto = z.infer<typeof swissProgressSchema>;

export const competitionStandingRowSchema = z.object({
  position: z.number().int().positive(),
  teamId: z.string().min(1),
  /** Team display name resolved server-side; absent on responses from older API versions. */
  teamName: z.string().min(1).nullable().optional(),
  played: z.number().int().nonnegative(),
  wins: z.number().int().nonnegative(),
  draws: z.number().int().nonnegative(),
  losses: z.number().int().nonnegative(),
  goalsFor: z.number().int().nonnegative(),
  goalsAgainst: z.number().int().nonnegative(),
  goalDifference: z.number().int(),
  /** Match points minus `pointsDeducted`; negative when deductions exceed them. */
  points: z.number().int(),
  /** Points taken away by active sanctions (ADR-0028). Absent on tables stored before them. */
  pointsDeducted: z.number().int().nonnegative().optional(),
  form: standingFormSchema,
  /** Swiss only. `points` already include the bye credit; `played` and W/D/L never do. */
  swiss: z
    .object({
      buchholz: z.number().int(),
      byes: z.number().int().nonnegative(),
      withdrawn: z.boolean(),
    })
    .optional(),
});

export type CompetitionStandingRowDto = z.infer<typeof competitionStandingRowSchema>;

export const competitionStandingStageKindSchema = z.enum(["league", "groups", "swiss"]);

export type CompetitionStandingStageKindDto = z.infer<typeof competitionStandingStageKindSchema>;

/**
 * One table: a league or Swiss stage, or one group of a groups stage (#359). Positions restart
 * in each table. Knockout and playoffs results are in no table. A table stored before the split
 * has no stage: every stage field is null until the competition is rebuilt.
 */
export const competitionStandingTableSchema = z.object({
  stageId: z.string().min(1).nullable(),
  stageKind: competitionStandingStageKindSchema.nullable(),
  stageOrder: z.number().int().nonnegative(),
  groupId: z.string().min(1).nullable(),
  /** Letter to show ("A", "B"…); null for a table that is not a group. */
  groupLabel: z.string().min(1).nullable(),
  /** Teams this table sends to a later stage; null when nothing qualifies from it. */
  qualifyingSpots: z.number().int().positive().nullable(),
  rows: z.array(competitionStandingRowSchema),
});

export type CompetitionStandingTableDto = z.infer<typeof competitionStandingTableSchema>;

export const competitionStandingSnapshotSchema = z.object({
  competitionId: z.string().min(1),
  organizationId: z.string().min(1),
  /**
   * Scoring and tiebreak formula, not the storage layout: splitting the table by stage and
   * group (#359) kept points → GD → GF, so it stays `points-gd-gf-v1`. Installed clients
   * validate this enum; adding a value would make them reject the whole response.
   */
  formulaVersion: z.enum(["points-gd-gf-v1", "swiss-points-buchholz-gd-gf-v1"]),
  /** In stage order, then group order. Defaults to none for a reader of an older API. */
  tables: z.array(competitionStandingTableSchema).default([]),
  /** @deprecated Rows of the first table only; read `tables`. Kept for older clients. */
  rows: z.array(competitionStandingRowSchema),
  sourceRevisionMax: z.number().int().nonnegative(),
  updatedAt: z.string().datetime(),
  /** @deprecated Qualifying spots of the first table; read `tables[].qualifyingSpots`. */
  playoffSpots: z.number().int().positive().nullable(),
  /** Round progress of a Swiss fixture; null in every other format. */
  swiss: swissProgressSchema.nullable(),
});

export type CompetitionStandingSnapshotDto = z.infer<typeof competitionStandingSnapshotSchema>;

export const getCompetitionStandingsResponseSchema = z.object({
  standings: competitionStandingSnapshotSchema.nullable(),
});

export type GetCompetitionStandingsResponse = z.infer<typeof getCompetitionStandingsResponseSchema>;

export const teamCompetitionStatsSchema = z.object({
  teamId: z.string().min(1),
  competitionId: z.string().min(1),
  organizationId: z.string().min(1),
  matchesPlayed: z.number().int().nonnegative(),
  minutes: z.number().nonnegative(),
  totals: playerStatisticTotalsSchema,
  averages: playerStatisticRatesSchema,
  per90: playerStatisticRatesSchema,
  partial: playerStatisticPartialFlagsSchema,
  sourceRevisionMax: z.number().int().nonnegative(),
  updatedAt: z.string().datetime(),
});

export type TeamCompetitionStatsDto = z.infer<typeof teamCompetitionStatsSchema>;

export const getCompetitionTeamStatisticsResponseSchema = z.object({
  teams: z.array(teamCompetitionStatsSchema),
  /** Absent from an older API. */
  dataSource: statisticsDataSourceSchema.optional(),
});

export type GetCompetitionTeamStatisticsResponse = z.infer<
  typeof getCompetitionTeamStatisticsResponseSchema
>;

export const rankingKindSchema = z.enum(["scorer", "assister", "rating", "mvp", "goalkeeper"]);

export type RankingKindDto = z.infer<typeof rankingKindSchema>;

export const rankingEligibilitySchema = z.object({
  minimumMatches: z.number().int().nonnegative(),
  minimumTeamMinutesRatio: z.number().min(0).max(1),
});

export type RankingEligibilityDto = z.infer<typeof rankingEligibilitySchema>;

export const rankingNamesRestrictionSchema = z.enum(["none", "some", "all"]);
export type RankingNamesRestrictionDto = z.infer<typeof rankingNamesRestrictionSchema>;

export const rankingRowSchema = z.object({
  position: z.number().int().positive(),
  playerProfileId: z.string().min(1),
  teamId: z.string().min(1).nullable(),
  /** Team display name when the actor may read that team's roster; null if restricted/unknown. */
  teamName: z.string().min(1).nullable().optional(),
  /** Player display name from the authorized team roster; null if restricted/unnamed. */
  playerDisplayName: z.string().min(1).nullable().optional(),
  value: z.number(),
  matchesPlayed: z.number().int().nonnegative(),
  minutes: z.number().nonnegative(),
});

export type RankingRowDto = z.infer<typeof rankingRowSchema>;

export const rankingSnapshotSchema = z.object({
  competitionId: z.string().min(1),
  organizationId: z.string().min(1),
  kind: rankingKindSchema,
  formulaVersion: z.literal("player-ranking-v1"),
  eligibility: rankingEligibilitySchema,
  rows: z.array(rankingRowSchema),
  sourceRevisionMax: z.number().int().nonnegative(),
  updatedAt: z.string().datetime(),
  /** Whether any team in the returned rows had its roster read refused for this actor. */
  namesRestricted: rankingNamesRestrictionSchema.optional(),
  /** Present when paginated with `limit` or `cursor`; null when no further rows remain. */
  nextCursor: z.string().min(1).nullable().optional(),
});

export type RankingSnapshotDto = z.infer<typeof rankingSnapshotSchema>;

export const getCompetitionRankingsQuerySchema = z.object({
  kind: rankingKindSchema.optional(),
  limit: cursorPaginationLimitSchema.optional(),
  cursor: cursorTokenSchema.optional(),
});

export type GetCompetitionRankingsQuery = z.infer<typeof getCompetitionRankingsQuerySchema>;

export const getCompetitionRankingsResponseSchema = z.object({
  rankings: z.array(rankingSnapshotSchema),
  /** Present when paginated for a single `kind` with `limit` or `cursor`. */
  nextCursor: z.string().min(1).nullable().optional(),
  /** Absent from an older API. */
  dataSource: statisticsDataSourceSchema
    .extend({
      /** Rankings this source can never fill: show them as unavailable, not as empty. */
      unavailableKinds: z.array(rankingKindSchema),
    })
    .optional(),
});

export type GetCompetitionRankingsResponse = z.infer<typeof getCompetitionRankingsResponseSchema>;

export const rebuildCompetitionStatisticsResponseSchema = z.object({
  competitionId: z.string().min(1),
  officialResultsProjected: z.number().int().nonnegative(),
  contributionsProjected: z.number().int().nonnegative(),
});
