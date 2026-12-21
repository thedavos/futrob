"use client";

import {
  ShieldCheckIcon,
  TrophyIcon,
  CalendarBlankIcon,
  ClockIcon,
  SealCheckIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { CompetitionDto } from "@futrob/api-contracts";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Skeleton, Stat, StatLabel } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { MetricStatValue } from "@/shared/presentation/stats/metric-stat-value.tsx";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";

const styles = stylex.create({
  grid: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(2,minmax(0,1fr))",
      [media.md]: "repeat(4,minmax(0,1fr))",
    },
    gap: "0.5rem",
  },
  metric: {
    padding: { default: "0.75rem", [media.sm]: "0.875rem" },
    backgroundColor: colors.surface,
    borderRadius: "var(--corner-lg)",
    gap: "0.375rem",
  },
  number: { display: "flex", alignItems: "center", gap: "0.5rem", maxWidth: "100%", minWidth: 0 },
  icon: { color: colors.primary, flexShrink: 0 },
  loading: { width: "3rem", height: "1.25rem" },
});

/** A KPI value: a real count (zero included), still loading, or unavailable after a failed read. */
export type OverviewMetric = number | "loading" | "unavailable";

/** Pending KPI: `partial` marks a lower bound when the activity page had more rows. */
export type OverviewPendingMetric =
  | { readonly count: number; readonly partial: boolean }
  | "loading"
  | "unavailable";

/** Progress ratio KPI: e.g. 15/15 officialized, or 0 when no encounters exist yet. */
export type OverviewRatioMetric =
  | { readonly done: number; readonly total: number }
  | "loading"
  | "unavailable";

function formatRatio(metric: OverviewRatioMetric, format: Intl.NumberFormat): string | null {
  if (metric === "loading" || metric === "unavailable") return null;
  if (metric.total === 0) return format.format(0);
  return `${format.format(metric.done)}/${format.format(metric.total)}`;
}

export function CompetitionOverviewKpis({
  teamRange,
  officialized,
  pending,
  teams,
  upcoming,
}: {
  readonly teamRange?: CompetitionDto["teams"] | null;
  readonly officialized: OverviewRatioMetric;
  readonly pending: OverviewPendingMetric;
  readonly teams: OverviewMetric;
  readonly upcoming: OverviewMetric;
}) {
  const { locale, t } = useI18n();
  const numberFormat = getNumberFormat(locale);
  const metrics = [
    {
      id: "teams",
      icon: UsersThreeIcon,
      label: t("competition.overview.kpi.teams"),
      loading: teams === "loading",
      value: teams === "loading" || teams === "unavailable" ? null : numberFormat.format(teams),
    },
    {
      id: "officialized",
      icon: teamRange ? ShieldCheckIcon : SealCheckIcon,
      label: teamRange
        ? t("competitions.form.minTeams")
        : t("competition.overview.kpi.officialized"),
      loading: !teamRange && officialized === "loading",
      value: teamRange
        ? numberFormat.format(teamRange.min)
        : formatRatio(officialized, numberFormat),
    },
    {
      id: "upcoming",
      icon: teamRange ? TrophyIcon : CalendarBlankIcon,
      label: teamRange ? t("competitions.form.maxTeams") : t("competition.overview.kpi.upcoming"),
      loading: !teamRange && upcoming === "loading",
      value: teamRange
        ? teamRange.max === null
          ? t("competitions.form.maxTeams.placeholder")
          : numberFormat.format(teamRange.max)
        : upcoming === "loading" || upcoming === "unavailable"
          ? null
          : numberFormat.format(upcoming),
    },
    {
      id: "pending",
      icon: ClockIcon,
      label: t("competition.overview.kpi.pending"),
      loading: pending === "loading",
      value:
        pending === "loading" || pending === "unavailable"
          ? null
          : `${numberFormat.format(pending.count)}${pending.partial ? "+" : ""}`,
    },
  ] as const;

  const emptyLabel = t("player.noData");
  const allLoading = metrics.every((metric) => metric.loading);

  return (
    <section aria-busy={allLoading || undefined} aria-label={t("competition.overview.kpi.label")}>
      <div {...applyStyles(styles.grid)}>
        {metrics.map(({ id, label, icon: Icon, value, loading }) => (
          <Stat key={id} className={styles.metric}>
            <div {...applyStyles(styles.number)}>
              <Icon size={18} aria-hidden {...applyStyles(styles.icon)} />
              {loading ? (
                <Skeleton role="status" aria-label={label} {...applyStyles(styles.loading)} />
              ) : (
                <MetricStatValue value={value} emptyLabel={emptyLabel} />
              )}
            </div>
            <StatLabel>{label}</StatLabel>
          </Stat>
        ))}
      </div>
    </section>
  );
}
