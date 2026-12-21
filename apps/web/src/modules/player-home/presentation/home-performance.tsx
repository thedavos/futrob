import { SectionHeading, SectionLink } from "@/shared/presentation/section-heading.tsx";
import { Link } from "@tanstack/react-router";
import {
  ChartLineUpIcon,
  CourtBasketballIcon,
  SoccerBallIcon,
  StarIcon,
  TrophyIcon,
} from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Caption, Card } from "@futrob/ui";
import { PlayerFormBadges } from "@/modules/statistics/presentation/player-profile/player-form-badges.tsx";
import { outcomeSplitLabel } from "@/modules/statistics/presentation/player-profile/player-profile-copy.ts";
import {
  outcomeSplit,
  type MatchOutcome,
} from "@/modules/statistics/presentation/player-profile/player-profile-model.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import { HomeKpiGroup, HomeKpiStat } from "@/shared/presentation/stats/home-kpi.tsx";
import { homeStyles } from "./home-card.tsx";
import type { PlayerHomePerformanceSlot } from "./player-home-model.ts";

const styles = stylex.create({
  card: {
    paddingInline: "1rem",
    paddingBlock: "0.625rem",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    gap: "0.625rem",
  },
  inlineForm: {
    order: { default: 1, "@container (min-width: 38rem)": 0 },
    flexBasis: { default: "100%", "@container (min-width: 38rem)": "auto" },
    marginBottom: { default: "0.5rem", "@container (min-width: 38rem)": 0 },
    marginInlineStart: { default: 0, "@container (min-width: 38rem)": "0.75rem" },
    flexWrap: "wrap",
  },

  sample: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
    flexWrap: "wrap",
    paddingBottom: "0.5rem",
  },
});

type RecentForm = { readonly recent: readonly MatchOutcome[] };

export function HomeForm({ recent }: RecentForm) {
  const { t } = useI18n();
  return (
    <Card className={styles.card}>
      <SectionHeading
        icon={ChartLineUpIcon}
        title={
          <>
            <span>{t("player.home.formSample", { count: recent.length })}</span> · EA
          </>
        }
        end={
          <SectionLink render={<Link to="/player/matches" />}>
            {t("player.matches.title")}
          </SectionLink>
        }
      />
      <div {...applyStyles(styles.sample)}>
        <PlayerFormBadges compact recent={recent} t={t} />
        <Caption>{outcomeSplitLabel(outcomeSplit(recent), t)}</Caption>
      </div>
    </Card>
  );
}

export function HomePerformance({
  slot,
  recent,
}: RecentForm & { readonly slot: PlayerHomePerformanceSlot }) {
  const { t, locale } = useI18n();
  if (slot.kind !== "stats") return null;
  const { profile } = slot;
  const summary = profile?.summary;
  const rating = summary?.averages.rating;
  const emptyLabel = t("player.noData");
  const numberFormat = getNumberFormat(locale, { maximumFractionDigits: 1 });

  return (
    <section aria-label={t("player.statistics.summary")}>
      <SectionHeading
        title={t("player.home.form")}
        end={
          <SectionLink render={<Link to="/player/statistics" />}>
            {t("player.home.stats")}
          </SectionLink>
        }
      >
        {recent.length ? (
          <div {...applyStyles(homeStyles.inline, styles.inlineForm)}>
            <PlayerFormBadges compact recent={recent} t={t} />
            <Caption>{t("player.home.formSample", { count: recent.length })}</Caption>
          </div>
        ) : null}
      </SectionHeading>
      <HomeKpiGroup>
        <HomeKpiStat
          emptyLabel={emptyLabel}
          icon={CourtBasketballIcon}
          label={t("player.home.stats.matches")}
          value={profile ? numberFormat.format(profile.sampleSize) : null}
        />
        <HomeKpiStat
          emptyLabel={emptyLabel}
          icon={TrophyIcon}
          label={t("player.home.stats.wins")}
          value={summary ? numberFormat.format(summary.wins) : null}
        />
        <HomeKpiStat
          emptyLabel={emptyLabel}
          icon={StarIcon}
          label={t("player.home.stats.rating")}
          value={rating == null ? null : numberFormat.format(rating)}
        />
        <HomeKpiStat
          emptyLabel={emptyLabel}
          icon={SoccerBallIcon}
          label={t("player.home.stats.goalsAssists")}
          value={
            summary && summary.averages.goals !== null && summary.averages.assists !== null
              ? numberFormat.format(summary.totals.goals + summary.totals.assists)
              : null
          }
        />
      </HomeKpiGroup>
      {!profile?.evolution.length ? <Caption>{t("player.noData")}</Caption> : null}
    </section>
  );
}
