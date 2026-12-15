"use client";

import type { PlayerRecentProviderMatchDto } from "@futrob/api-contracts";
import { StatHint } from "@futrob/ui";
import { ChartPieIcon, HandshakeIcon, SoccerBallIcon, StarIcon } from "@phosphor-icons/react";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import { formatSignedNumber } from "@/shared/presentation/stats/format-signed-number.ts";
import {
  ProfileKpiGroup,
  ProfileKpiSkeletonGroup,
  ProfileKpiStat,
} from "@/shared/presentation/stats/profile-kpi.tsx";
import { ratingTrendVsLast, type MatchRecordSummary } from "./player-match-view.ts";

type TrendDirection = "up" | "down" | "flat";

const TREND_STATUS_KEYS = {
  up: "player.matches.performance.improved",
  down: "player.matches.performance.declined",
  flat: "player.matches.performance.unchanged",
} as const satisfies Record<TrendDirection, ParameterlessMessageKey>;

/**
 * Filtered-view KPI strip for Mis partidos. Uses the canonical `ProfileKpiGroup` / `ProfileKpiStat`
 * composition so hints explain balance, averages, and sample size without inventing a third KPI pattern.
 */
export function ViewRecord({
  matches,
  numberFormat,
  record,
}: {
  readonly matches: readonly PlayerRecentProviderMatchDto[];
  readonly numberFormat: Intl.NumberFormat;
  readonly record: MatchRecordSummary;
}) {
  const { locale, t } = useI18n();
  const percentFormat = getNumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 0,
  });

  const decided = record.wins + record.draws + record.losses;
  const balanceValue = decided > 0 ? `${record.wins}–${record.draws}–${record.losses}` : null;
  const balanceHint =
    decided > 0
      ? t("player.matches.record.balanceHint", {
          percent: percentFormat.format(record.wins / decided),
          total: matches.length,
        })
      : t("player.matches.results.count", { count: matches.length });

  const ratingValue =
    record.averageRating === null ? null : numberFormat.format(record.averageRating);
  const ratingHint = ratingHintView(matches, record, numberFormat, t);

  const goalsValue = record.goals === null ? null : numberFormat.format(record.goals);
  const goalsHint = goalsHintCopy(record, numberFormat, t);

  const assistsValue = record.assists === null ? null : numberFormat.format(record.assists);
  const assistsHint = assistsHintCopy(record, numberFormat, t);

  const emptyLabel = t("player.noData");

  return (
    <section aria-label={t("player.matches.record.label")}>
      <ProfileKpiGroup>
        <ProfileKpiStat
          emptyLabel={emptyLabel}
          hint={<StatHint>{balanceHint}</StatHint>}
          icon={ChartPieIcon}
          label={t("player.statistics.record")}
          metric="record-balance"
          value={balanceValue}
        />
        <ProfileKpiStat
          emptyLabel={emptyLabel}
          hint={
            ratingHint ? (
              <StatHint
                aria-label={ratingHint.ariaLabel}
                data-rating-trend={ratingHint.trendDirection}
              >
                {ratingHint.text}
              </StatHint>
            ) : null
          }
          icon={StarIcon}
          label={t("player.matches.performance.averageRating")}
          metric="record-rating"
          value={ratingValue}
        />
        <ProfileKpiStat
          emptyLabel={emptyLabel}
          hint={goalsHint ? <StatHint>{goalsHint}</StatHint> : null}
          icon={SoccerBallIcon}
          label={t("player.metric.goals")}
          metric="record-goals"
          value={goalsValue}
        />
        <ProfileKpiStat
          emptyLabel={emptyLabel}
          hint={assistsHint ? <StatHint>{assistsHint}</StatHint> : null}
          icon={HandshakeIcon}
          label={t("player.metric.assists")}
          metric="record-assists"
          value={assistsValue}
        />
      </ProfileKpiGroup>
    </section>
  );
}

export function RecordLoading() {
  const { t } = useI18n();
  return <ProfileKpiSkeletonGroup count={4} label={t("player.matches.record.loading")} />;
}

type RatingHintView = {
  readonly text: string;
  readonly ariaLabel?: string;
  readonly trendDirection?: TrendDirection;
};

function trendDirection(delta: number): TrendDirection {
  if (delta > 0.005) return "up";
  if (delta < -0.005) return "down";
  return "flat";
}

function ratingHintView(
  matches: readonly PlayerRecentProviderMatchDto[],
  record: MatchRecordSummary,
  numberFormat: Intl.NumberFormat,
  t: Translator,
): RatingHintView | null {
  if (record.averageRating === null) {
    return record.contributions.playedAppearances === 0
      ? { text: t("player.matches.record.noPlayedHint") }
      : null;
  }
  const trend = ratingTrendVsLast(matches);
  if (trend) {
    const direction = trendDirection(trend.delta);
    const delta = formatSignedNumber(trend.delta, numberFormat);
    return {
      text: t("player.matches.record.ratingTrendHint", { delta, count: trend.window }),
      ariaLabel: t("player.matches.performance.trendAria", {
        status: t(TREND_STATUS_KEYS[direction]),
        delta,
        count: trend.window,
      }),
      trendDirection: direction,
    };
  }
  if (record.contributions.playedAppearances > 0) {
    return {
      text: t("player.matches.record.playedHint", {
        count: record.contributions.playedAppearances,
      }),
    };
  }
  return { text: t("player.statistics.rating.hint") };
}

function goalsHintCopy(
  record: MatchRecordSummary,
  numberFormat: Intl.NumberFormat,
  t: Translator,
): string | null {
  if (record.goals === null || record.contributions.playedAppearances === 0) {
    return null;
  }
  const average = numberFormat.format(record.goals / record.contributions.playedAppearances);
  if (record.contributions.teamGoalShare.kind === "ready") {
    const percent = numberFormat.format(Math.round(record.contributions.teamGoalShare.ratio * 100));
    return t("player.matches.record.goalsWithShareHint", { average, percent });
  }
  return t("player.statistics.goals.hint", { average });
}

function assistsHintCopy(
  record: MatchRecordSummary,
  numberFormat: Intl.NumberFormat,
  t: Translator,
): string | null {
  if (record.assists === null || record.contributions.playedAppearances === 0) {
    return null;
  }
  const average = numberFormat.format(record.assists / record.contributions.playedAppearances);
  if (record.goalsPlusAssists !== null) {
    return t("player.matches.record.assistsWithGaHint", {
      average,
      ga: numberFormat.format(record.goalsPlusAssists),
    });
  }
  return t("player.statistics.assists.hint", { average });
}
