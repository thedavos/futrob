import { Link } from "@tanstack/react-router";
import {
  CaretRightIcon,
  CourtBasketballIcon,
  SoccerBallIcon,
  StarIcon,
  TrophyIcon,
} from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Caption, Heading, TextLink, typography } from "@futrob/ui";
import { PlayerFormBadges } from "@/modules/statistics/presentation/player-profile/player-form-badges.tsx";
import { lastOutcomes } from "@/modules/statistics/presentation/player-profile/player-profile-model.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import { HomeKpiGroup, HomeKpiStat } from "@/shared/presentation/stats/home-kpi.tsx";
import { homeStyles } from "./home-card.tsx";
import type { PlayerHomePerformanceSlot } from "./player-home-model.ts";

const styles = stylex.create({
  sample: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
    flexWrap: "wrap",
    paddingTop: "0.75rem",
  },
});

export function HomePerformance({ slot }: { readonly slot: PlayerHomePerformanceSlot }) {
  const { t, locale } = useI18n();
  if (slot.kind !== "stats") return null;
  const { profile } = slot;
  const summary = profile?.summary;
  const rating = summary?.averages.rating;
  const emptyLabel = t("player.noData");
  const numberFormat = getNumberFormat(locale, { maximumFractionDigits: 1 });
  const recent = lastOutcomes(profile?.evolution ?? [], 5);
  return (
    <section aria-label={t("player.statistics.summary")}>
      <div {...applyStyles(homeStyles.sectionHeader)}>
        <Heading className={typography.title}>{t("player.home.form")}</Heading>
        <TextLink
          text="caption"
          className={homeStyles.link}
          render={<Link to="/player/statistics" />}
        >
          {t("player.home.stats")}
          <CaretRightIcon aria-hidden size={14} />
        </TextLink>
      </div>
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
      {recent.length ? (
        <div {...applyStyles(styles.sample)}>
          <PlayerFormBadges compact recent={recent} t={t} />
          <Caption>{t("player.home.formSample", { count: recent.length })}</Caption>
        </div>
      ) : (
        <Caption>{t("player.noData")}</Caption>
      )}
    </section>
  );
}
