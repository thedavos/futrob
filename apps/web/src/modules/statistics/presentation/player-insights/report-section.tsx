import { Link } from "@tanstack/react-router";
import {
  ArrowRightIcon,
  ChartPieIcon,
  HandshakeIcon,
  SoccerBallIcon,
  StarIcon,
  TargetIcon,
  TrendUpIcon,
} from "@phosphor-icons/react";
import type { GetMyPlayerInsightsResponse, PlayerFindingDto } from "@futrob/api-contracts";
import { applyStyles, Body, Caption, Heading, StatHint, TextLink, typography } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { ProfileKpiGroup, ProfileKpiStat } from "@/shared/presentation/stats/profile-kpi.tsx";
import { CATEGORY_KEYS, outcomeLabel } from "../player-profile/player-profile-copy.ts";
import { profileLayout } from "../player-profile/player-profile-layout.ts";
import { FINDING_METRIC_KEYS, insightFormat, recommendationText } from "./insights-copy.ts";
import { SampleLine } from "./insights-notices.tsx";
import { styles } from "./player-insights.styles.ts";

export type ReadyInsights = Extract<GetMyPlayerInsightsResponse, { status: "ready" }>;
/** Club and calendar days that «Volver» restores after opening a match. */
export type MatchSearch = { readonly club?: string; readonly from: string; readonly to: string };

export function ReportSection({
  insights: { report, scope, findings },
  matchSearch,
}: {
  readonly insights: ReadyInsights;
  readonly matchSearch: MatchSearch;
}) {
  const { t, locale } = useI18n();
  const format = insightFormat(locale);
  const { record, rating, goals, assists, mvps, bestMatch, recommendation } = report;
  const perMatch = (value: number | null) =>
    value === null ? null : (
      <StatHint>{t("player.statistics.goals.hint", { average: format.number(value) })}</StatHint>
    );
  const total = (value: number | null) => (value === null ? null : format.number(value));
  return (
    <>
      <section
        aria-label={t("insights.report.title")}
        {...applyStyles(profileLayout.panel, styles.stack)}
      >
        <div {...applyStyles(styles.tight)}>
          <Heading as="h3" className={profileLayout.title}>
            {t("insights.report.title")}
          </Heading>
          <SampleLine matches={report.matches} period={scope.observedPeriod} />
        </div>
        <ProfileKpiGroup integrated>
          <ProfileKpiStat
            integrated
            emptyLabel={t("player.noData")}
            icon={ChartPieIcon}
            label={t("player.statistics.record")}
            value={`${record.wins}–${record.draws}–${record.losses}`}
            hint={
              record.winRate === null ? null : (
                <StatHint>
                  {t("player.statistics.record.hint", { percent: format.percent(record.winRate) })}
                </StatHint>
              )
            }
          />
          <ProfileKpiStat
            integrated
            emptyLabel={t("player.noData")}
            icon={StarIcon}
            label={t("player.metric.rating")}
            value={total(rating.value)}
            hint={
              <StatHint>{t("insights.sample.ratings", { count: rating.sampleCount })}</StatHint>
            }
          />
          <ProfileKpiStat
            integrated
            emptyLabel={t("player.noData")}
            icon={SoccerBallIcon}
            label={t("player.metric.goals")}
            value={total(goals.total)}
            hint={perMatch(goals.perMatch)}
          />
          <ProfileKpiStat
            integrated
            emptyLabel={t("player.noData")}
            icon={HandshakeIcon}
            label={t("player.metric.assists")}
            value={total(assists.total)}
            hint={perMatch(assists.perMatch)}
          />
        </ProfileKpiGroup>
        <Caption>
          {mvps.total === null
            ? t("insights.report.mvpMissing")
            : t("insights.report.mvp", { count: mvps.total, matches: mvps.sampleCount })}
          {record.unknown > 0
            ? ` ${t("insights.report.unknown", { count: record.unknown })}`
            : null}
        </Caption>
        {bestMatch ? (
          <div {...applyStyles(styles.callout)}>
            <div {...applyStyles(styles.line)}>
              <Body as="span" weight="semibold">
                {t("insights.report.best", { rating: format.number(bestMatch.rating) })}
              </Body>
              <TextLink
                text="caption"
                className={styles.link}
                render={
                  <Link
                    to="/player/matches/$providerKey/$externalMatchId"
                    params={{
                      providerKey: bestMatch.providerKey,
                      externalMatchId: bestMatch.externalMatchId,
                    }}
                    search={matchSearch}
                  />
                }
              >
                {t("insights.report.openMatch")} <ArrowRightIcon size={16} aria-hidden />
              </TextLink>
            </div>
            <Caption>
              {[
                t("insights.report.against", { opponent: bestMatch.opponentName }),
                format.date(bestMatch.occurredAt),
                bestMatch.goalsFor === null || bestMatch.goalsAgainst === null
                  ? t("insights.report.noScore")
                  : `${outcomeLabel(bestMatch.outcome, t)} ${bestMatch.goalsFor}–${bestMatch.goalsAgainst}`,
                bestMatch.goals === null
                  ? null
                  : t("insights.report.goals", { count: bestMatch.goals }),
                bestMatch.assists === null
                  ? null
                  : t("insights.report.assists", { count: bestMatch.assists }),
                bestMatch.isMvp ? "MVP" : null,
              ]
                .filter((part) => part !== null)
                .join(" · ")}
            </Caption>
          </div>
        ) : (
          <Caption>{t("insights.report.noBest")}</Caption>
        )}
        {recommendation ? (
          <Body>
            <strong {...applyStyles(styles.lime)}>{t("insights.report.next")}</strong>{" "}
            {recommendationText(recommendation, t, format)}
          </Body>
        ) : null}
      </section>
      <Findings findings={findings} />
    </>
  );
}

function Findings({ findings }: { readonly findings: ReadyInsights["findings"] }) {
  const { t } = useI18n();
  return (
    <>
      <div {...applyStyles(styles.columns)}>
        <FindingList kind="strengths" items={findings.strengths} />
        <FindingList kind="opportunities" items={findings.opportunities} />
      </div>
      {findings.withheld.length > 0 ? (
        <section
          aria-label={t("insights.withheld.title")}
          {...applyStyles(profileLayout.panel, styles.stack)}
        >
          <div {...applyStyles(styles.tight)}>
            <Heading as="h3" className={profileLayout.title}>
              {t("insights.withheld.title")}
            </Heading>
            <Caption>{t("insights.withheld.description")}</Caption>
          </div>
          <ul {...applyStyles(styles.list)}>
            {findings.withheld.map((item) => (
              <li key={item.metric} {...applyStyles(typography.body, styles.item)}>
                <span {...applyStyles(styles.line)}>
                  <span>{t(FINDING_METRIC_KEYS[item.metric])}</span>
                  <Caption as="span">
                    {item.reason === "missing_data"
                      ? t("insights.withheld.missing")
                      : item.reason === "zero_denominator"
                        ? t("insights.withheld.zero")
                        : t(`insights.withheld.${item.requiredUnit}`, {
                            observed: item.observed,
                            required: item.required,
                          })}
                  </Caption>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

function FindingList({
  kind,
  items,
}: {
  readonly kind: "strengths" | "opportunities";
  readonly items: readonly PlayerFindingDto[];
}) {
  const { t, locale } = useI18n();
  const format = insightFormat(locale);
  const title = t(`insights.${kind}.title`);
  const Glyph = kind === "strengths" ? TrendUpIcon : TargetIcon;
  return (
    <section aria-label={title} {...applyStyles(profileLayout.panel, styles.stack)}>
      <Heading as="h3" className={[profileLayout.title, styles.title]}>
        <Glyph
          size={18}
          aria-hidden
          {...applyStyles(styles.icon, kind === "strengths" ? styles.lime : styles.muted)}
        />
        {title}
      </Heading>
      {items.length === 0 ? <Caption>{t(`insights.${kind}.empty`)}</Caption> : null}
      <ul {...applyStyles(styles.list)}>
        {items.map((item) => (
          <li key={item.metric} {...applyStyles(typography.body, styles.item)}>
            <span {...applyStyles(styles.line)}>
              <strong {...applyStyles(styles.strong)}>{t(FINDING_METRIC_KEYS[item.metric])}</strong>
              <strong {...applyStyles(styles.strong)}>
                {format.value(item.value, item.unit)}
                {item.unit === "per_match" ? ` ${t("insights.unit.perMatch")}` : null}
              </strong>
            </span>
            <Caption>
              {[
                t("insights.finding.attribute", {
                  name: t(CATEGORY_KEYS[item.attribute]),
                  score: item.attributeScore === null ? "—" : format.number(item.attributeScore),
                }),
                item.attempts === null
                  ? t("player.statistics.matchesCount", { count: item.sampleCount })
                  : t("insights.finding.attempts", {
                      attempts: format.number(item.attempts),
                      count: item.sampleCount,
                    }),
                format.range(item.period),
              ].join(" · ")}
            </Caption>
            <span>{recommendationText(item.recommendation, t, format)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
