import {
  PLAYER_STATISTIC_METRICS,
  RANKING_KINDS,
  type PlayerAggregateStats,
  type PlayerStatisticMetric,
  type RankingKind,
} from "@futrob/statistics";

export type StatisticsDataMetric = PlayerStatisticMetric | "minutes";

const DATA_METRICS: readonly StatisticsDataMetric[] = ["minutes", ...PLAYER_STATISTIC_METRICS];

/** What people record by hand when the competition captures individual statistics (ADR-0035). */
const MANUAL_METRICS: ReadonlySet<StatisticsDataMetric> = new Set([
  "goals",
  "assists",
  "yellowCards",
  "redCards",
]);

const METRIC_BY_RANKING = {
  scorer: "goals",
  assister: "assists",
  rating: "rating",
  mvp: "mvpAwards",
  goalkeeper: "saves",
} as const satisfies Record<RankingKind, StatisticsDataMetric>;

export interface CompetitionDataSettings {
  readonly resultSource: "ea-clubs" | "manual";
  readonly manualPlayerStatsEnabled: boolean;
}

export interface StatisticsDataSource {
  readonly resultSource: CompetitionDataSettings["resultSource"];
  /** Metrics this source never measures: unknown, not zero. */
  readonly unavailableMetrics: readonly StatisticsDataMetric[];
}

/**
 * Declares what a competition's statistics can and cannot tell, before any match is played.
 * A Team's goals come from the official score, so they never depend on recorded scorers.
 */
export function competitionDataSource(
  settings: CompetitionDataSettings,
  subject: "player" | "team",
): StatisticsDataSource {
  const { resultSource, manualPlayerStatsEnabled } = settings;
  return {
    resultSource,
    unavailableMetrics:
      resultSource === "ea-clubs"
        ? []
        : DATA_METRICS.filter(
            (metric) =>
              !(subject === "team" && metric === "goals") &&
              (!manualPlayerStatsEnabled || !MANUAL_METRICS.has(metric)),
          ),
  };
}

export function unavailableRankingKinds(source: StatisticsDataSource): readonly RankingKind[] {
  return RANKING_KINDS.filter((kind) =>
    source.unavailableMetrics.includes(METRIC_BY_RANKING[kind]),
  );
}

/**
 * Metrics no match behind an aggregate ever measured. A personal aggregate can mix EA and
 * manual competitions, so it is read from the figures instead of a competition's settings.
 */
export function unobservedMetrics(
  stats: Pick<PlayerAggregateStats, "minutes" | "averages" | "partial">,
): readonly StatisticsDataMetric[] {
  return DATA_METRICS.filter((metric) =>
    metric === "minutes"
      ? stats.partial.minutes && stats.minutes === 0
      : stats.partial[metric] && stats.averages[metric] === null,
  );
}
