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
  details,
  inTable,
}: {
  readonly ranking: Ranking;
  readonly label: string;
  readonly comparison: string;
  readonly toggle: ReactNode;
  readonly details: ReactNode;
  readonly inTable: boolean;
}) {
  const { locale, t } = useI18n();
  const first = ranking.rows[0];
  if (!first) return null;

  const number = getNumberFormat(locale, { maximumFractionDigits: 2 });
  return (
    <Card
      aria-label={t("competition.rankings.summary.label")}
      className={[styles.summary, inTable && styles.mobileOnly]}
    >
      <div {...applyStyles(styles.spotlight)}>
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
      <div {...applyStyles(styles.summaryFooter)}>
        <Caption as="span" className={styles.wrap}>
          {comparison}
        </Caption>
        {toggle}
      </div>
      {details}
    </Card>
  );
}

export function PortalRankingDetails({
  id,
  ranking,
}: {
  readonly id: string;
  readonly ranking: Ranking;
}) {
  const { locale, t } = useI18n();
  const [leader, next] = ranking.rows;
  if (!leader) return null;
  const { bestPerMatch, playerCount, teamCount } = publicRankingSummary(ranking);
  const number = getNumberFormat(locale, { maximumFractionDigits: 2 });
  const rate = getNumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const usesRate = rankingUsesPerMatchRate(ranking.kind);
  const players = next ? [leader, next] : [leader];

  return (
    <section
      id={id}
      aria-label={t(next ? "portal.rankings.comparison" : "portal.rankings.performance")}
      {...applyStyles(styles.details)}
    >
      <div {...applyStyles(styles.comparisonGrid, !next && styles.solo)}>
        {players.map((player) => (
          <div
            key={`${player.position}:${player.playerName}:${player.teamName}`}
            {...applyStyles(styles.playerStats)}
          >
            <div {...applyStyles(styles.summaryIdentity)}>
              <Text weight="semibold" className={styles.wrap}>
                {player.playerName}
              </Text>
              {player.teamName ? <Caption as="span">{player.teamName}</Caption> : null}
            </div>
            <dl {...applyStyles(styles.metrics)}>
              <div>
                <dt>{t(`competition.rankings.metric.${ranking.kind}`)}</dt>
                <dd {...applyStyles(styles.stat, player === leader && styles.highlight)}>
                  {number.format(player.value)}
                </dd>
              </div>
              <div>
                <dt>{t("portal.rankings.col.matches")}</dt>
                <dd {...applyStyles(styles.stat)}>{number.format(player.matchesPlayed)}</dd>
              </div>
              {usesRate ? (
                <div>
                  <dt>{t("portal.rankings.col.perMatch")}</dt>
                  <dd {...applyStyles(styles.stat)}>
                    {player.matchesPlayed > 0
                      ? rate.format(player.value / player.matchesPlayed)
                      : "—"}
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>
        ))}
      </div>
      <div {...applyStyles(styles.context)}>
        <Caption as="span" className={styles.fact}>
          <UsersThreeIcon aria-hidden="true" size={16} />
          <span>
            {t("competition.rankings.summary.players")} · {number.format(playerCount)}
            {teamCount > 0
              ? ` · ${t("competition.rankings.summary.teams", { count: number.format(teamCount) })}`
              : null}
          </span>
        </Caption>
        <Caption as="span" className={styles.fact}>
          <GaugeIcon aria-hidden="true" size={16} />
          <span>
            {!usesRate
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
          </span>
        </Caption>
      </div>
    </section>
  );
}
