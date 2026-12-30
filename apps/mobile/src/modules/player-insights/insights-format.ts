import type {
  ComparedPlayerDto,
  PlayerInsightsScopeDto,
  PlayerRecommendationDto,
} from "@futrob/api-contracts";
import type { PlayerInsightsCopy } from "./player-insights-copy";

/** «—» marks a value EA did not send. It is never printed as zero. */
export const MISSING = "—";

type Period = NonNullable<PlayerInsightsScopeDto["observedPeriod"]>;
type Stats = ComparedPlayerDto["stats"];

/** Hermes may lack Intl.DateTimeFormat.formatRange. Keep cross-year ranges unambiguous. */
export function compactPeriod(locale: string, { from, to }: Period, includeYear = false) {
  const start = new Date(from);
  const end = new Date(to);
  const sameYear = start.getFullYear() === end.getFullYear();
  const sameMonth = sameYear && start.getMonth() === end.getMonth();
  const spanish = locale.startsWith("es");
  const day = new Intl.DateTimeFormat(locale, { day: "numeric" });
  const month = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" });
  const year = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" });
  if (!sameYear) return year.format(start) + " – " + year.format(end);
  const last = includeYear ? year : month;
  if (sameMonth && start.getDate() === end.getDate()) return last.format(end);
  if (!spanish && sameMonth) {
    return (
      month.format(start) + " – " + day.format(end) + (includeYear ? ", " + end.getFullYear() : "")
    );
  }
  return (sameMonth ? day : month).format(start) + " – " + last.format(end);
}

export function insightsFormat(copy: PlayerInsightsCopy) {
  const decimals = new Intl.NumberFormat(copy.locale, { maximumFractionDigits: 2 });
  const tenths = new Intl.NumberFormat(copy.locale, { maximumFractionDigits: 1 });
  const day = new Intl.DateTimeFormat(copy.locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  const number = (value: number | null) => (value === null ? MISSING : decimals.format(value));
  const percent = (fraction: number | null) =>
    fraction === null ? MISSING : copy.percent(tenths.format(fraction * 100));
  const date = (iso: string) => day.format(new Date(iso));

  /** A finding's value with its unit. The rating scale needs none: its label names it. */
  function measure(value: number, unit: PlayerRecommendationDto["unit"]): string {
    switch (unit) {
      case "rating":
        return number(value);
      case "ratio":
        return percent(value);
      case "per_match":
        return copy.report.perMatch(number(value));
      default: {
        const _exhaustive: never = unit;
        return _exhaustive;
      }
    }
  }

  return {
    number,
    percent,
    date,
    /** Signed by hand: Hermes on iOS does not support every `signDisplay`. */
    signed(value: number) {
      const digits = decimals.format(Math.abs(value));
      if (value === 0 || digits === decimals.format(0)) return decimals.format(0);
      return `${value > 0 ? "+" : "−"}${digits}`;
    },
    period({ from, to }: Period) {
      const [first, last] = [date(from), date(to)];
      return first === last ? first : `${first} – ${last}`;
    },
    /** A recommendation target with its unit, to read inside a sentence. */
    target(value: number, unit: PlayerRecommendationDto["unit"]) {
      return unit === "rating" ? copy.findings.ratingTarget(number(value)) : measure(value, unit);
    },
    measure,
    /** One compared metric: averages per match, MVP awards in total, rates as percentages. */
    stat(stats: Stats, key: keyof Stats): string {
      const metric = stats[key];
      if ("state" in metric) {
        return metric.state === "zero_denominator"
          ? copy.teammates.noAttempts
          : percent(metric.value);
      }
      if ("value" in metric) return number(metric.value);
      return number(key === "mvps" ? metric.total : metric.perMatch);
    },
  };
}

export type InsightsFormat = ReturnType<typeof insightsFormat>;
