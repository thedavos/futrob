import { SectionHeading } from "@/shared/presentation/section-heading.tsx";
import trophy from "@/assets/trophy.webp";
import type { PageBreadcrumbItem } from "@/shared/presentation/page-trail.tsx";
import { PageHeading } from "@/shared/presentation/page-heading.tsx";
import { useState } from "react";
import {
  ClockIcon,
  HandshakeIcon,
  MedalIcon,
  SealCheckIcon,
  SoccerBallIcon,
} from "@phosphor-icons/react";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Caption,
  Stat,
  StatLabel,
  StatValue,
  StatHint,
  typography,
} from "@futrob/ui";
import { ShellPitch } from "@/shared/presentation/shell/shell-pitch.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getNumberFormat, getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { StatViewSelector } from "./stat-view-selector.tsx";
import {
  competitionMetric,
  hasPartialMetrics,
  isMeasured,
  type StatView,
} from "./competition-statistics.ts";
import { DataSourceNotice } from "./data-source-notice.tsx";
import {
  PartialMark,
  StatRing,
  PlayerStatsDetails,
  type StatsProps,
} from "./player-competition-stats-details.tsx";
import { styles } from "./player-competition-stats.styles.ts";
import type { PlayerCompetitionStatsView } from "./player-competition-stats-page.tsx";

const items = [
  { metric: "goals", icon: SoccerBallIcon, label: "player.metric.goals" },
  { metric: "assists", icon: HandshakeIcon, label: "player.metric.assists" },
  { metric: "mvpAwards", icon: MedalIcon, label: "competition.teamStats.column.mvpAwards" },
] as const;

function Summary({ stats, unit, format, t }: StatsProps) {
  const { value: rating, partial: partialRating } = competitionMetric(stats, unit, "rating");
  return (
    <div {...applyStyles(styles.hero)}>
      <ShellPitch {...applyStyles(styles.pitch)} />
      <Stat className={styles.grade}>
        <StatRing ratio={rating === null ? null : rating / 10} tone="attack">
          <StatValue
            size={rating === null ? "empty" : "compact"}
            tone={rating === null ? "muted" : "default"}
            className={rating === null ? styles.empty : styles.rating}
          >
            {rating === null ? t("player.noData") : format.format(rating)}
          </StatValue>
        </StatRing>
        <div {...applyStyles(styles.note)}>
          <StatLabel>{t("player.metric.rating")}</StatLabel>
          <StatHint>
            {t("player.statistics.rating.hint")}
            {partialRating ? <PartialMark t={t} /> : null}
          </StatHint>
        </div>
      </Stat>
      {items.map(({ metric, icon: Icon, label }) => {
        const cell = competitionMetric(stats, unit, metric);
        const hint = competitionMetric(
          stats,
          unit === "totals" ? "averages" : "totals",
          metric,
        ).value;
        return (
          <Stat key={metric} className={[styles.kpi, metric === "goals" && styles.first]}>
            <StatLabel className={styles.label}>
              <Icon aria-hidden size={16} {...applyStyles(styles.glyph)} />
              {t(label)}
              {cell.partial ? <PartialMark t={t} /> : null}
            </StatLabel>
            <StatValue
              size={cell.value === null ? "empty" : "compact"}
              tone={cell.value === null ? "muted" : "default"}
              className={cell.value === null ? styles.empty : styles.value}
            >
              {cell.value === null ? t("player.noData") : format.format(cell.value)}
            </StatValue>
            {hint !== null ? (
              <StatHint>
                {unit === "totals"
                  ? t("player.statistics.goals.hint", { average: format.format(hint) })
                  : t("player.competitionStats.total", { value: format.format(hint) })}
              </StatHint>
            ) : null}
          </Stat>
        );
      })}
    </div>
  );
}

export function PlayerStatsReady({
  view,
  breadcrumb,
}: {
  readonly breadcrumb?: readonly PageBreadcrumbItem[];
  readonly view: Extract<PlayerCompetitionStatsView, { kind: "ready" }>;
}) {
  const { stats, refreshFailed } = view;
  const { locale, t } = useI18n();
  const [unit, setUnit] = useState<StatView>("totals");
  const intl = locale === "en" ? "en-GB" : "es-ES";
  const format = getNumberFormat(intl, { maximumFractionDigits: 2 });
  const date = getDateTimeFormat(intl, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <main {...applyStyles(styles.page)}>
      <section aria-label={t("player.statistics.summary")} {...applyStyles(styles.summary)}>
        <PageHeading
          title={t("pages.competitionPlayer.stats.title")}
          breadcrumb={breadcrumb}
          identity={<img alt="" src={trophy} width={40} height={40} data-outline="none" />}
          description={
            <Caption as="p" className={styles.meta}>
              <SealCheckIcon aria-hidden size={15} {...applyStyles(styles.official)} />
              {t("competition.teamStats.official")} ·{" "}
              {t("player.competitionStats.matches", { count: stats.matchesPlayed })}
              {!stats.partial.minutes && isMeasured(stats, "minutes") ? (
                <span>· {t("player.matchDetail.minutesPlayed", { minutes: stats.minutes })}</span>
              ) : null}
            </Caption>
          }
          actions={<StatViewSelector t={t} view={unit} onViewChange={setUnit} />}
        />
        {refreshFailed ? (
          <RetryAlert
            message={t("player.competitionStats.refreshFailed")}
            retry={refreshFailed.retry}
            t={t}
            variant="warning"
          />
        ) : null}
        <Summary stats={stats} unit={unit} format={format} t={t} />
      </section>
      <DataSourceNotice metrics={stats.unavailableMetrics} />
      {hasPartialMetrics(stats) ? (
        <Alert variant="warning">
          <AlertDescription>
            <span aria-hidden>* </span>
            <span>{t("player.partialData.description")}</span>
          </AlertDescription>
        </Alert>
      ) : null}
      <div>
        <SectionHeading title={t("player.competitionStats.detail")} />
        <PlayerStatsDetails stats={stats} unit={unit} format={format} t={t} />
      </div>
      <footer {...applyStyles(typography.caption, styles.meta, styles.footer)}>
        <ClockIcon aria-hidden size={14} />
        <time dateTime={stats.updatedAt}>
          {t("competition.teamStats.summary.updated", {
            date: date.format(new Date(stats.updatedAt)),
          })}
        </time>
      </footer>
    </main>
  );
}
