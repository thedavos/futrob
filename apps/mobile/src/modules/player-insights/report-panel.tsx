import { calendarDayKind } from "@futrob/sdk";
import { usePersonalClub } from "@/modules/player-space/player-space-data";
import { Scene, Meter, ClubMark } from "@/ui/player-art";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View, Pressable } from "react-native";
import type { PlayerFindingDto, PlayerRecommendationDto } from "@futrob/api-contracts";
import { nativeRoute } from "@/modules/identity/native-route";
import { theme } from "@/theme/theme";
import { Card, Icon, EmptyState, List, ListItem, ListSection, Text } from "@/ui";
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
  compact,
  insights: { report, findings, scope },
  copy,
}: {
  compact: boolean;
  insights: ReadyInsights;
  copy: PlayerInsightsCopy;
}) {
  const format = insightsFormat(copy);
  const [showStrength, setShowStrength] = useState(false);
  if (report.matches === 0) {
    return (
      <>
        <CoverageNotice scope={scope} copy={copy} />
        <EmptyState title={copy.report.emptyTitle} description={copy.report.emptyDescription} />
      </>
    );
  }
  const { record, goals, assists } = report;
  const contributions =
    goals.total !== null &&
    assists.total !== null &&
    goals.sampleCount === report.matches &&
    assists.sampleCount === report.matches
      ? goals.total + assists.total
      : null;
  const es = copy.locale.startsWith("es");
  const strongContribution = findings.strengths.find(
    ({ metric }) => metric === "goalInvolvementsPerMatch",
  );
  const averageTitle = strongContribution
    ? es
      ? "Punto fuerte"
      : "Strength"
    : es
      ? "Tu promedio"
      : "Your average";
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
      <Scene>
        <Text role="small" color="muted-foreground">
          {copy.locale.startsWith("es") ? "Tu aporte en ataque" : "Your attacking contribution"}
        </Text>
        {contributions !== null ? (
          <Text role="heading" tabular style={{ maxWidth: "66%", top: -1 }}>
            {contributions}{" "}
            {es
              ? contributions === 1
                ? "participación\nen goles"
                : "participaciones\nen goles"
              : contributions === 1
                ? "goal contribution"
                : "goal contributions"}
          </Text>
        ) : null}
        <Text role={contributions === null ? "heading" : "small"} tabular>
          {total(report.goals).value} {copy.report.goals.toLowerCase()} ·{" "}
          {total(report.assists).value} {copy.report.assists.toLowerCase()}
        </Text>
        {contributions === null ? <Text role="caption">{copy.matches(report.matches)}</Text> : null}
      </Scene>
      {contributions !== null ? (
        <ListSection prominent title={averageTitle}>
          <List>
            <ListItem
              tabular
              leading={<Icon name="target" size={22} />}
              onPress={
                compact && strongContribution ? () => setShowStrength(!showStrength) : undefined
              }
              expanded={compact && strongContribution ? showStrength : undefined}
              accessibilityHint={
                compact && strongContribution
                  ? es
                    ? "Mostrar u ocultar muestra y recomendación"
                    : "Show or hide sample and recommendation"
                  : undefined
              }
              trailing={showStrength ? <Icon name="chevron-down" size={16} /> : undefined}
              title={
                format.number(contributions / report.matches) +
                (es ? " goles o asistencias por partido" : " goals or assists per match")
              }
              description={
                es
                  ? "Promedio de tus " +
                    report.matches +
                    (report.matches === 1 ? " actuación." : " actuaciones.")
                  : "Average over " + copy.matches(report.matches)
              }
            />
          </List>
          {showStrength && strongContribution ? (
            <View style={{ gap: theme.spacing[1] }}>
              <FindingSample item={strongContribution} copy={copy} format={format} />
              <Text role="small" color="muted-foreground">
                {adviceText(strongContribution.recommendation, copy, format)}
              </Text>
            </View>
          ) : null}
        </ListSection>
      ) : null}
      <Findings
        compact={compact}
        title={es ? "Para mejorar" : copy.findings.opportunities}
        items={findings.opportunities}
        copy={copy}
      />
      {report.bestMatch ? <BestMatch match={report.bestMatch} copy={copy} format={format} /> : null}
      <Findings
        compact={compact}
        title={copy.findings.strengths}
        items={
          compact && contributions !== null
            ? findings.strengths.filter((item) => item !== strongContribution)
            : findings.strengths
        }
        copy={copy}
      />
      <Card title={copy.report.title} style={compact ? { marginTop: theme.spacing[8] } : undefined}>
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
  const { club } = usePersonalClub();
  const today = calendarDayKind(new Date(match.occurredAt), new Date()) === "today";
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
    <List>
      <ListItem
        leading={
          club ? (
            <ClubMark club={{ name: club.externalClubName, imageUrl: club.imageUrl }} size={26} />
          ) : (
            <Icon name="shield" size={24} />
          )
        }
        title={
          (copy.locale.startsWith("es") ? "Mejor partido" : "Best match") +
          " · " +
          format.number(match.rating)
        }
        description={
          today
            ? (copy.locale.startsWith("es") ? "Hoy contra " : "Today vs ") + match.opponentName
            : [title, score, format.date(match.occurredAt)].join(" · ")
        }
        accessibilityLabel={`${title}, ${description}`}
        tabular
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
  );
}

function Findings({
  compact,
  title,
  items,
  copy,
}: {
  title: string;
  compact: boolean;
  items: readonly PlayerFindingDto[];
  copy: PlayerInsightsCopy;
}) {
  const format = insightsFormat(copy);
  const [expanded, setExpanded] = useState<PlayerFindingDto["metric"]>();
  if (items.length === 0) return null;
  return (
    <>
      <Text role="title" style={{ top: -0.5 }}>
        {title}
      </Text>
      <Card>
        {items.map((item) => (
          <View key={item.metric} style={{ gap: compact ? 12 : 8 }}>
            {compact ? (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: expanded === item.metric }}
                accessibilityHint={
                  copy.locale.startsWith("es") ? "Ver muestra y periodo" : "Show sample and period"
                }
                hitSlop={{ top: 12, bottom: 12 }}
                onPress={() => setExpanded(expanded === item.metric ? undefined : item.metric)}
                style={{ flexDirection: "row", gap: 8, alignItems: "center" }}
              >
                <Text role="strong" style={{ flex: 1 }}>
                  {copy.findings.metrics[item.metric]}
                </Text>
                <Text role="strong">{format.measure(item.value, item.unit)}</Text>
              </Pressable>
            ) : (
              <Text role="strong">
                {copy.findings.metrics[item.metric]} · {format.measure(item.value, item.unit)}
              </Text>
            )}
            {!compact || expanded === item.metric ? (
              <FindingSample item={item} copy={copy} format={format} />
            ) : null}
            {item.unit === "ratio" ? <Meter value={item.value * 100} /> : null}
            <Text role="small" color="muted-foreground" tabular>
              {adviceText(item.recommendation, copy, format)}
            </Text>
          </View>
        ))}
      </Card>
    </>
  );
}

function FindingSample({
  item,
  copy,
  format,
}: {
  item: PlayerFindingDto;
  copy: PlayerInsightsCopy;
  format: InsightsFormat;
}) {
  return (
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
  );
}
