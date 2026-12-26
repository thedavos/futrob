import { useRouter } from "expo-router";
import { View } from "react-native";
import type { PlayerFindingDto, PlayerRecommendationDto } from "@futrob/api-contracts";
import { nativeRoute } from "@/modules/identity/native-route";
import { theme } from "@/theme/theme";
import { Card, EmptyState, List, ListItem, ListSection, Text } from "@/ui";
import { CoverageNotice, StatGrid } from "./insight-parts";
import { insightsFormat, type InsightsFormat } from "./insights-format";
import type { PlayerInsightsCopy } from "./player-insights-copy";
import type { ReadyInsights } from "./player-insights-types";

export function adviceText(
  { code, role, target, unit }: PlayerRecommendationDto,
  copy: PlayerInsightsCopy,
  format: InsightsFormat,
): string {
  const advice = copy.findings.advice[code];
  return (advice[role] ?? advice.any)(format.target(target, unit));
}

/** Period summary, best performance, and what the numbers say about strengths and gaps. */
export function ReportPanel({
  insights: { report, findings, scope },
  copy,
}: {
  insights: ReadyInsights;
  copy: PlayerInsightsCopy;
}) {
  const format = insightsFormat(copy);
  if (report.matches === 0) {
    return (
      <>
        <CoverageNotice scope={scope} copy={copy} />
        <EmptyState title={copy.report.emptyTitle} description={copy.report.emptyDescription} />
      </>
    );
  }
  const { record } = report;
  // Say how much of the sample is behind a figure only when it is not all of it.
  const sample = (count: number) =>
    count < report.matches ? copy.sample(count, report.matches) : undefined;
  const total = (metric: typeof report.goals) => ({
    value: format.number(metric.total),
    hint:
      sample(metric.sampleCount) ??
      (metric.perMatch === null ? undefined : copy.report.perMatch(format.number(metric.perMatch))),
  });

  return (
    <>
      <Card title={copy.report.title}>
        <CoverageNotice scope={scope} copy={copy} />
        <StatGrid
          stats={[
            { label: copy.report.matches, value: format.number(report.matches) },
            {
              label: copy.report.record,
              value: `${record.wins}–${record.draws}–${record.losses}`,
              hint: record.unknown > 0 ? copy.report.unknown(record.unknown) : undefined,
            },
            { label: copy.report.winRate, value: format.percent(record.winRate) },
            {
              label: copy.report.rating,
              value: format.number(report.rating.value),
              hint: sample(report.rating.sampleCount),
            },
            { label: copy.report.goals, ...total(report.goals) },
            { label: copy.report.assists, ...total(report.assists) },
            {
              label: copy.report.mvps,
              value: format.number(report.mvps.total),
              hint: sample(report.mvps.sampleCount),
            },
          ]}
        />
        {report.recommendation ? (
          <View style={{ gap: theme.spacing[1] }}>
            <Text role="label">{copy.report.recommendation}</Text>
            <Text color="muted-foreground">{adviceText(report.recommendation, copy, format)}</Text>
          </View>
        ) : null}
      </Card>
      {report.bestMatch ? <BestMatch match={report.bestMatch} copy={copy} format={format} /> : null}
      <Findings title={copy.findings.strengths} items={findings.strengths} copy={copy} />
      <Findings title={copy.findings.opportunities} items={findings.opportunities} copy={copy} />
      {findings.strengths.length + findings.opportunities.length === 0 ? (
        <Text color="muted-foreground">{copy.findings.none}</Text>
      ) : null}
      {findings.withheld.length > 0 ? (
        <ListSection title={copy.findings.withheld}>
          <List>
            {findings.withheld.map((item) => (
              <ListItem
                key={item.metric}
                title={copy.findings.metrics[item.metric]}
                description={
                  item.reason === "insufficient_sample"
                    ? copy.findings.insufficient(
                        item.observed,
                        copy.findings.units[item.requiredUnit](item.required),
                      )
                    : copy.findings.reasons[item.reason]
                }
              />
            ))}
          </List>
        </ListSection>
      ) : null}
    </>
  );
}

function BestMatch({
  match,
  copy,
  format,
}: {
  match: NonNullable<ReadyInsights["report"]["bestMatch"]>;
  copy: PlayerInsightsCopy;
  format: InsightsFormat;
}) {
  const router = useRouter();
  const score =
    match.goalsFor === null || match.goalsAgainst === null
      ? copy.report.noScore
      : `${match.goalsFor}–${match.goalsAgainst}`;
  const title = copy.report.versus(match.opponentName);
  const description = [
    copy.report.ratingValue(format.number(match.rating)),
    score,
    format.date(match.occurredAt),
  ].join(" · ");
  return (
    <ListSection title={copy.report.bestMatch}>
      <List>
        <ListItem
          title={title}
          description={description}
          accessibilityLabel={`${title}, ${description}`}
          accessibilityHint={copy.report.openMatch}
          onPress={() =>
            router.push(
              nativeRoute(
                `/player/matches/${match.providerKey}/${encodeURIComponent(match.externalMatchId)}`,
              ),
            )
          }
        />
      </List>
    </ListSection>
  );
}

function Findings({
  title,
  items,
  copy,
}: {
  title: string;
  items: readonly PlayerFindingDto[];
  copy: PlayerInsightsCopy;
}) {
  const format = insightsFormat(copy);
  if (items.length === 0) return null;
  return (
    <Card title={title}>
      {items.map((item) => (
        <View key={item.metric} accessible style={{ gap: theme.spacing[1] }}>
          <Text role="label">
            {copy.findings.metrics[item.metric]} · {format.measure(item.value, item.unit)}
          </Text>
          <Text role="caption" color="muted-foreground">
            {[
              copy.attributes[item.attribute],
              item.attempts === null ? null : copy.findings.attempts(format.number(item.attempts)),
              copy.matches(item.sampleCount),
              format.period(item.period),
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
          <Text>{adviceText(item.recommendation, copy, format)}</Text>
        </View>
      ))}
    </Card>
  );
}
