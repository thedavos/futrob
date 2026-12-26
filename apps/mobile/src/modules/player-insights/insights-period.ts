export const INSIGHTS_PERIOD_IDS = ["recent", "week", "month", "quarter"] as const;
export type InsightsPeriodId = (typeof INSIGHTS_PERIOD_IDS)[number];

export interface InsightsPeriod {
  readonly from: string;
  readonly to: string;
}

const DAYS = {
  week: 7,
  month: 30,
  quarter: 90,
} satisfies Record<Exclude<InsightsPeriodId, "recent">, number>;

/**
 * Bounds for the API (`to` exclusive), counted in the player's local days with today included.
 * They only change at midnight, so they are stable enough to key a query. `recent` sends no
 * bounds: it is everything EA has.
 */
export function insightsPeriod(
  id: InsightsPeriodId,
  now: Date = new Date(),
): InsightsPeriod | undefined {
  if (id === "recent") return undefined;
  const day = (offset: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset).toISOString();
  return { from: day(1 - DAYS[id]), to: day(1) };
}
