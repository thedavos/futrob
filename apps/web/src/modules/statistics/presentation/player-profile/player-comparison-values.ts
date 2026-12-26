import type { GetMyGameProfileResponse } from "@futrob/api-contracts";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";

export type Insights = NonNullable<
  Extract<GetMyGameProfileResponse, { status: "ready" }>["insights"]
>;
export type Ready = Extract<Insights, { status: "ready" }>;
export const metrics = {
  rating: "player.metric.rating",
  goals: "player.metric.goals",
  assists: "player.metric.assists",
  accuracy: "plus.passes",
} as const;
export type Metric = keyof typeof metrics;
export function metricValues(insights: Ready, key: Metric, locale: string) {
  const percent = key === "accuracy";
  const number = getNumberFormat(locale, {
    maximumFractionDigits: 2,
    minimumFractionDigits: percent ? 0 : 1,
  });
  const signed = getNumberFormat(locale, { maximumFractionDigits: 2, signDisplay: "exceptZero" });
  const before = insights.previous[key],
    now = insights.current[key];
  const scale = percent ? 1 : key === "rating" ? 10 : Math.max(1, before ?? 0, now ?? 0);
  const format = (v: number | null) =>
    v === null ? "—" : number.format(v * (percent ? 100 : 1)) + (percent ? " %" : "");
  // The API sends the change, already in percentage points for accuracy; an older one does not.
  const difference = insights.delta
    ? insights.delta[percent ? "accuracyPoints" : key]
    : before === null || now === null
      ? null
      : (now - before) * (percent ? 100 : 1);
  const change = difference === null ? null : Number(difference.toFixed(2));
  const height = (v: number | null) => (v === null ? null : Math.min(1, Math.max(0, v / scale)));
  return {
    key,
    previous: format(before),
    current: format(now),
    first: height(before),
    last: height(now),
    change,
    delta: change === null ? "—" : signed.format(change) + (percent ? " pp" : ""),
  };
}
