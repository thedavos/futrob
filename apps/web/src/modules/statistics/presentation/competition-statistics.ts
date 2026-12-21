import type { PlayerPersonalStatsDto } from "@futrob/api-contracts";
export const STAT_VIEWS = ["totals", "averages", "per90"] as const;
export type StatView = (typeof STAT_VIEWS)[number];
type OfficialStats = Pick<PlayerPersonalStatsDto, "totals" | "averages" | "per90" | "partial">;
export type StatMetric = keyof OfficialStats["averages"];

// Unobserved totals are stored as zero. Only an observed average makes that zero meaningful.
// Ratings always use the per-match average, regardless of the selected unit.
export function competitionMetric(stats: OfficialStats, view: StatView, key: StatMetric) {
  const average = stats.averages[key];
  const value =
    key === "rating" ? average : view === "totals" && average === null ? null : stats[view][key];
  const partial =
    value !== null &&
    (stats.partial[key] || (view === "per90" && key !== "rating" && stats.partial.minutes));
  return { value, partial };
}
