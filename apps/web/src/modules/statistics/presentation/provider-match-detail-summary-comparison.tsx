"use client";

import { useId, useState } from "react";
import { ArrowsLeftRightIcon } from "@phosphor-icons/react";
import { SectionHeading } from "@/shared/presentation/section-heading.tsx";
import * as stylex from "@stylexjs/stylex";
import {
  applyProps,
  applyStyles,
  Card,
  CardContent,
  CardHeader,
  ChoiceGroup,
  ChoiceGroupItem,
  motion,
  typography,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  comparisonBarShares,
  TEAM_COMPARISON_METRICS,
  type TeamComparisonMetric,
  type TeamComparisonModel,
  type TeamComparisonMetricKey,
  type TeamStatValue,
} from "./provider-match-detail-model.ts";

const filters = ["all", "attack", "pass", "defense"] as const;
type Filter = (typeof filters)[number];
const category = {
  goals: "attack",
  shots: "attack",
  assists: "attack",
  passesMade: "pass",
  passAccuracy: "pass",
  tacklesMade: "defense",
  redCards: "defense",
  yellowCards: "defense",
} as const satisfies Record<TeamComparisonMetricKey, Exclude<Filter, "all">>;

const styles = stylex.create({
  filters: {
    backgroundColor: colors.background,
    borderRadius: "var(--corner-lg)",
    padding: "0.1875rem",
    display: "grid",
    gap: "0.125rem",
    gridTemplateColumns: "repeat(4,minmax(0,1fr))",
  },
  filter: {
    minWidth: 0,
    paddingInline: "0.125rem",
    fontSize: "var(--text-xs)",
    fontWeight: 500,
    borderWidth: 0,
    borderRadius: "var(--corner-md)",
    color: { default: colors.mutedForeground, ":is([data-checked])": colors.primary },
    backgroundColor: {
      default: "transparent",
      ":hover": colors.muted,
      ":is([data-checked])": colors.accent,
    },
  },
  key: { width: "0.5rem", height: "0.5rem", borderRadius: "0.125rem", flexShrink: 0 },
  score: {
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
    fontSize: "var(--text-lg)",
    fontWeight: 600,
  },
  card: {
    display: "flex",
    minWidth: 0,
    minHeight: 0,
    alignSelf: "start",
    flexDirection: "column",
  },
  header: {
    display: "flex",
    flexDirection: "column",
    padding: "0.75rem",
    gap: "0.625rem",
  },
  clubs: {
    display: "grid",
    gridTemplateColumns: "minmax(0,1fr) auto minmax(0,1fr)",
    alignItems: "center",
    gap: "0.5625rem",
  },
  content: {
    display: "flex",
    minHeight: 0,
    flexGrow: 1,
    flexDirection: "column",
    paddingInline: "0.75rem",
    paddingBottom: "0.875rem",
  },
  list: {
    display: "flex",
    flexGrow: 1,
    padding: 0,
    margin: 0,
    listStyleType: "none",
    flexDirection: "column",
    gap: "0.625rem",
  },
  club: {
    display: "flex",
    minWidth: 0,
    alignItems: "center",
    gap: "0.375rem",
  },
  clubEnd: {
    justifyContent: "flex-end",
  },
  clubName: {
    fontWeight: 600,
    minWidth: 0,
    overflowWrap: "anywhere",
  },
  clubNameEnd: {
    textAlign: "end",
  },
  crest: {
    width: "1.625rem",
    height: "1.625rem",
    flexShrink: 0,
  },
  row: {
    display: "grid",
    gridTemplateColumns: "3rem minmax(0, 1fr) 3rem",
    gridTemplateRows: "auto auto",
    columnGap: "0.25rem",
    rowGap: "0.25rem",
    alignItems: "center",
  },
  metricLabel: {
    gridColumn: "2",
    gridRow: "1",
    letterSpacing: "normal",
    textAlign: "center",
    color: colors.mutedForeground,
  },
  selectedValue: {
    gridColumn: "1",
    gridRow: "1",
    whiteSpace: "nowrap",
    fontVariantNumeric: "tabular-nums",
    fontWeight: 600,
  },
  bars: {
    gridColumn: "1 / -1",
    gridRow: "2",
    display: "grid",
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    alignItems: "center",
    gap: "0.25rem",
  },
  opponentValue: {
    gridColumn: "3",
    gridRow: "1",
    textAlign: "end",
    whiteSpace: "nowrap",
    fontVariantNumeric: "tabular-nums",
    fontWeight: 600,
  },
  bar: {
    height: "0.375rem",
    overflow: "hidden",
    borderRadius: "var(--corner-full)",
    backgroundColor: colors.border,
  },
  fill: {
    height: "100%",
    borderRadius: "var(--corner-full)",
  },
  fillPrimary: {
    backgroundColor: colors.primary,
  },
  fillOpponent: {
    backgroundColor: colors.info,
  },
  fillStart: { transformOrigin: "left" },
  fillEnd: {
    transformOrigin: "right",
    marginInlineStart: "auto",
  },
});

export function TeamComparisonSection({
  comparison,
  numberFormat,
  percentFormat,
  t,
}: {
  readonly comparison: TeamComparisonModel;
  readonly numberFormat: Intl.NumberFormat;
  readonly percentFormat: Intl.NumberFormat;
  readonly t: Translator;
}) {
  const headingId = useId();
  const [filter, setFilter] = useState<Filter>("all");
  const metrics = TEAM_COMPARISON_METRICS.filter(
    ({ key }) => filter === "all" || category[key] === filter,
  );
  const selectedGoals = comparison.selected.stats.goals;
  const opponentGoals = comparison.opponent.stats.goals;
  return (
    <Card data-team-comparison="" aria-labelledby={headingId} className={styles.card}>
      <CardHeader className={styles.header}>
        <SectionHeading
          id={headingId}
          icon={ArrowsLeftRightIcon}
          title={t("player.matchDetail.comparison")}
        />
        <div {...applyStyles(styles.clubs)}>
          <ComparisonClubSide side="selected" team={comparison.selected.team} />
          <span {...applyStyles(styles.score)}>
            {selectedGoals.kind === "ready" && opponentGoals.kind === "ready"
              ? numberFormat.format(selectedGoals.value) +
                " – " +
                numberFormat.format(opponentGoals.value)
              : "–"}
          </span>
          <ComparisonClubSide side="opponent" team={comparison.opponent.team} />
        </div>
        <ChoiceGroup<Filter>
          aria-label={t("player.matchDetail.comparison.filter")}
          value={filter}
          onValueChange={setFilter}
          className={styles.filters}
        >
          {filters.map((option) => (
            <ChoiceGroupItem
              key={option}
              appearance="pill"
              dense
              className={styles.filter}
              value={option}
            >
              {option === "all"
                ? t("player.matchDetail.comparison.all")
                : t(`player.statistics.attribute.${option}`)}
            </ChoiceGroupItem>
          ))}
        </ChoiceGroup>
      </CardHeader>
      <CardContent className={styles.content}>
        <ul key={filter} {...applyStyles(styles.list, motion.reveal)}>
          {metrics.map((metric) => (
            <ComparisonMetricRow
              key={metric.key}
              metric={metric}
              numberFormat={numberFormat}
              opponent={comparison.opponent.stats[metric.key]}
              percentFormat={percentFormat}
              selected={comparison.selected.stats[metric.key]}
              t={t}
            />
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function ComparisonClubSide({
  side,
  team,
}: {
  readonly side: "selected" | "opponent";
  readonly team: TeamComparisonModel["selected"]["team"];
}) {
  const isOpponent = side === "opponent";

  return (
    <div data-comparison-club={side} {...applyStyles(styles.club, isOpponent && styles.clubEnd)}>
      {isOpponent ? null : (
        <ClubCrestAvatar className={styles.crest} imageUrl={team.imageUrl} name={team.name} />
      )}
      {isOpponent && <span aria-hidden {...applyStyles(styles.key, styles.fillOpponent)} />}
      <p {...applyStyles(typography.caption, styles.clubName, isOpponent && styles.clubNameEnd)}>
        {team.name}
      </p>
      {!isOpponent && <span aria-hidden {...applyStyles(styles.key, styles.fillPrimary)} />}
      {isOpponent ? (
        <ClubCrestAvatar className={styles.crest} imageUrl={team.imageUrl} name={team.name} />
      ) : null}
    </div>
  );
}

function ComparisonMetricRow({
  metric,
  numberFormat,
  opponent,
  percentFormat,
  selected,
  t,
}: {
  readonly metric: TeamComparisonMetric;
  readonly numberFormat: Intl.NumberFormat;
  readonly opponent: TeamStatValue;
  readonly percentFormat: Intl.NumberFormat;
  readonly selected: TeamStatValue;
  readonly t: Translator;
}) {
  const shares = comparisonBarShares(selected, opponent, metric.format);
  const label = t(metric.labelKey);
  const selectedLabel = formatStatValue(selected, metric, numberFormat, percentFormat);
  const opponentLabel = formatStatValue(opponent, metric, numberFormat, percentFormat);
  return (
    <li
      aria-label={`${label}: ${statValueSpoken(selected, metric, numberFormat, percentFormat, t)} ${statValueSpoken(opponent, metric, numberFormat, percentFormat, t)}`}
      data-comparison-metric={metric.key}
      {...applyStyles(styles.row)}
    >
      <p {...applyStyles(typography.label, styles.metricLabel)}>{label}</p>
      <p {...applyStyles(typography.subtitle, styles.selectedValue)}>{selectedLabel}</p>
      <div {...applyStyles(styles.bars)}>
        <ComparisonBar fill="primary" percent={shares.selected} side="selected" />
        <ComparisonBar fill="opponent" percent={shares.opponent} side="opponent" />
      </div>
      <p {...applyStyles(typography.subtitle, styles.opponentValue)}>{opponentLabel}</p>
    </li>
  );
}

function ComparisonBar({
  fill,
  percent,
  side,
}: {
  readonly fill: "primary" | "opponent";
  readonly percent: number;
  readonly side: "selected" | "opponent";
}) {
  return (
    <div data-comparison-bar={side} {...applyStyles(styles.bar)}>
      <div
        data-comparison-fill={String(Math.round(percent))}
        {...applyProps(
          undefined,
          { width: `${percent}%` },
          styles.fill,
          fill === "primary" ? styles.fillPrimary : styles.fillOpponent,
          side === "selected" ? styles.fillEnd : styles.fillStart,
          motion.fill,
        )}
      />
    </div>
  );
}

function formatStatValue(
  value: TeamStatValue,
  metric: TeamComparisonMetric,
  numberFormat: Intl.NumberFormat,
  percentFormat: Intl.NumberFormat,
): string {
  if (value.kind === "unknown") return "—";
  switch (metric.format) {
    case "count":
      return numberFormat.format(value.value);
    case "percent":
      return percentFormat.format(value.value);
    default: {
      const _exhaustive: never = metric.format;
      return _exhaustive;
    }
  }
}

function statValueSpoken(
  value: TeamStatValue,
  metric: TeamComparisonMetric,
  numberFormat: Intl.NumberFormat,
  percentFormat: Intl.NumberFormat,
  t: Translator,
): string {
  if (value.kind === "unknown") return t("player.noData");
  return formatStatValue(value, metric, numberFormat, percentFormat);
}
