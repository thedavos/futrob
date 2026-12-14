import type { ReactNode } from "react";
import { CrownSimpleIcon, GaugeIcon, UsersThreeIcon } from "@phosphor-icons/react";
import type { GetPublicRankingResponse } from "@futrob/api-contracts";
import { applyStyles, Caption, Card, Score, Text } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import { publicRankingSummary, rankingUsesPerMatchRate } from "./public-portal-model.ts";
import { rankingsStyles as styles } from "./public-portal-rankings.styles.ts";

type Ranking = GetPublicRankingResponse["ranking"];

export function PortalRankingSummaryStrip({
  ranking,
  label,
  comparison,
  toggle,
  detailsId,
  inTable,
}: {
  readonly ranking: Ranking;
  readonly label: string;
  readonly comparison: string;
  readonly toggle: ReactNode;
  readonly detailsId: string | undefined;
  readonly inTable: boolean;
}) {
  const { locale, t } = useI18n();
  const first = ranking.rows[0];
  if (!first) return null;

  const { bestPerMatch, playerCount, teamCount } = publicRankingSummary(ranking);
  const number = getNumberFormat(locale, { maximumFractionDigits: 2 });
  const rate = getNumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <Card
      aria-label={t("competition.rankings.summary.label")}
      className={[styles.summary, inTable && !detailsId && styles.mobileOnly]}
    >
      <div {...applyStyles(styles.spotlight, inTable && styles.inTableSpotlight)}>
        <div {...applyStyles(styles.summaryIdentity)}>
          <Caption as="span" className={styles.leaderLabel}>
            <CrownSimpleIcon aria-hidden="true" size={16} weight="fill" />
            {label}
          </Caption>
          <Text weight="bold" className={styles.leaderName}>
            {first.playerName}
          </Text>
          <Caption as="span" className={styles.wrap}>
            {[first.teamName, t("portal.cover.matchesPlayed", { count: first.matchesPlayed })]
              .filter(Boolean)
              .join(" · ")}
          </Caption>
        </div>
        <div {...applyStyles(styles.figure)}>
          <Score align="end">{number.format(first.value)}</Score>
          <Caption as="span">{t(`competition.rankings.metric.${ranking.kind}`)}</Caption>
        </div>
      </div>
      <div {...applyStyles(styles.summaryFooter, inTable && styles.inTableFooter)}>
        <Caption as="span" className={styles.wrap}>
          {comparison}
        </Caption>
        {toggle}
      </div>
      {detailsId ? (
        <div id={detailsId} {...applyStyles(styles.details)}>
          <div {...applyStyles(styles.fact)}>
            <UsersThreeIcon aria-hidden="true" size={18} />
            <Text>
              {t("competition.rankings.summary.players")} · {number.format(playerCount)}
              {teamCount > 0
                ? ` · ${t("competition.rankings.summary.teams", { count: number.format(teamCount) })}`
                : null}
            </Text>
          </div>
          <div {...applyStyles(styles.fact)}>
            <GaugeIcon aria-hidden="true" size={18} />
            <Text>
              {!rankingUsesPerMatchRate(ranking.kind)
                ? t("portal.rankings.summary.perMatchRatingHint")
                : [
                    t("portal.rankings.summary.perMatch"),
                    bestPerMatch
                      ? rate.format(bestPerMatch.rate)
                      : t("competition.rankings.summary.unavailable"),
                    bestPerMatch?.playerName,
                    bestPerMatch?.teamName,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
            </Text>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
