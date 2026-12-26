import type { PlayerPersonalStatsDto, StatisticsDataMetricDto } from "@futrob/api-contracts";
export const STAT_VIEWS = ["totals", "averages", "per90"] as const;
export type StatView = (typeof STAT_VIEWS)[number];
/** Metrics nobody measured (ADR-0035): their totals still travel as `0` and never show as one. */
type Unmeasured = { readonly unavailableMetrics?: readonly StatisticsDataMetricDto[] };
type OfficialStats = Pick<PlayerPersonalStatsDto, "totals" | "averages" | "per90" | "partial"> &
  Unmeasured;
export type StatMetric = keyof OfficialStats["averages"];

export function isMeasured(stats: Unmeasured, metric: StatisticsDataMetricDto): boolean {
  return !stats.unavailableMetrics?.includes(metric);
}

/** Whether some matches lack a metric the source does measure. */
export function hasPartialMetrics(stats: Pick<OfficialStats, "partial"> & Unmeasured): boolean {
  return Object.entries(stats.partial).some(
    ([metric, isPartial]) =>
      isPartial && !stats.unavailableMetrics?.some((unmeasured) => unmeasured === metric),
  );
}

// Unobserved totals are stored as zero. Only an observed average makes that zero meaningful.
// Ratings always use the per-match average, regardless of the selected unit.
export function competitionMetric(stats: OfficialStats, view: StatView, key: StatMetric) {
  if (!isMeasured(stats, key)) return { value: null, partial: false };
  const average = stats.averages[key];
  const value =
    key === "rating" ? average : view === "totals" && average === null ? null : stats[view][key];
  const partial =
    value !== null &&
    (stats.partial[key] || (view === "per90" && key !== "rating" && stats.partial.minutes));
  return { value, partial };
}
