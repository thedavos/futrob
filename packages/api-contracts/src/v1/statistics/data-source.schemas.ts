import { z } from "zod";

/** Every figure a statistics payload carries, minutes included. */
export const statisticsDataMetricSchema = z.enum([
  "minutes",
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

/**
 * Metrics nobody measured. Their totals are still sent as `0` for older clients: show them as
 * unavailable, never as a zero.
 */
export const unavailableMetricsSchema = z.array(statisticsDataMetricSchema);

/** Where a competition's statistics come from and what that source cannot measure. */
export const statisticsDataSourceSchema = z.object({
  resultSource: z.enum(["ea-clubs", "manual"]),
  unavailableMetrics: unavailableMetricsSchema,
});

export type StatisticsDataMetricDto = z.infer<typeof statisticsDataMetricSchema>;
export type StatisticsDataSourceDto = z.infer<typeof statisticsDataSourceSchema>;
