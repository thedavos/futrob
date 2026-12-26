import { useState } from "react";
import { View, type TextStyle } from "react-native";
import { theme } from "@/theme/theme";
import { Button, Card, Dialog, EmptyState, List, ListItem, ListSection, Text } from "@/ui";
import { CoverageNotice, InsightState } from "./insight-parts";
import { insightsFormat, MISSING, type InsightsFormat } from "./insights-format";
import type { InsightsPeriod } from "./insights-period";
import type { PlayerInsightsCopy } from "./player-insights-copy";
import type { ReadyInsights, ReadyTeammateComparison } from "./player-insights-types";
import { useMyTeammateComparison, type PlayerPlusScope } from "./player-plus-data";
import { comparableAttributes, RadarChart, type RadarSeries } from "./radar-chart";

type Teammate = ReadyInsights["chemistry"]["teammates"][number];

/** Chemistry with each teammate and, once one is chosen, the shared-match comparison. */
export function TeammatesPanel({
  insights,
  copy,
  scope,
  period,
  teammateId,
  onTeammateChange,
}: {
  insights: ReadyInsights;
  copy: PlayerInsightsCopy;
  scope: PlayerPlusScope;
  period: InsightsPeriod | undefined;
  teammateId: string | null;
  onTeammateChange: (teammateId: string | null) => void;
}) {
  const [picking, setPicking] = useState(false);
  const format = insightsFormat(copy);
  const { teammates } = insights.chemistry;

  const picker = (
    <TeammateList
      teammates={teammates}
      selectedId={teammateId}
      copy={copy}
      format={format}
      onSelect={(id) => {
        setPicking(false);
        onTeammateChange(id);
      }}
    />
  );
  if (teammateId === null) {
    return (
      <>
        <Chemistry insights={insights} copy={copy} format={format} />
        {teammates.length > 0 ? (
          <ListSection title={copy.teammates.pick}>{picker}</ListSection>
        ) : (
          <EmptyState
            title={copy.teammates.emptyTitle}
            description={copy.teammates.emptyDescription}
          />
        )}
      </>
    );
  }
  return (
    <>
      <View style={{ gap: theme.spacing[2] }}>
        {teammates.length > 0 ? (
          <Button
            variant="secondary"
            label={copy.teammates.change}
            onPress={() => setPicking(true)}
          />
        ) : null}
        <Button
          variant="ghost"
          label={copy.teammates.clear}
          onPress={() => onTeammateChange(null)}
        />
      </View>
      <TeammateComparison scope={scope} period={period} teammateId={teammateId} copy={copy} />
      <Dialog
        open={picking}
        onClose={() => setPicking(false)}
        title={copy.teammates.change}
        closeLabel={copy.teammates.close}
      >
        {picker}
      </Dialog>
    </>
  );
}

/** Record, win rate and own rating; a rate or rating EA did not send is left out. */
function resultTexts(
  { record, ownRating }: Pick<Teammate, "record" | "ownRating">,
  copy: PlayerInsightsCopy,
  format: InsightsFormat,
): string[] {
  const texts = [copy.teammates.record(record.wins, record.draws, record.losses)];
  if (record.winRate !== null) texts.push(copy.teammates.winRate(format.percent(record.winRate)));
  if (ownRating.value !== null) {
    texts.push(copy.teammates.ownRating(format.number(ownRating.value)));
  }
  return texts;
}

function Chemistry({
  insights: { chemistry, scope },
  copy,
  format,
}: {
  insights: ReadyInsights;
  copy: PlayerInsightsCopy;
  format: InsightsFormat;
}) {
  const { baseline, bestPair, teammates } = chemistry;
  const best =
    bestPair.status === "ready"
      ? teammates.find(({ teammateId }) => teammateId === bestPair.teammateId)
      : undefined;
  return (
    <Card title={copy.teammates.chemistry}>
      <Text color="muted-foreground">{copy.teammates.chemistryDescription}</Text>
      <CoverageNotice scope={scope} copy={copy} />
      {best ? (
        <View
          accessible
          style={{
            gap: theme.spacing[1],
            padding: theme.spacing[4],
            borderRadius: theme.corner.lg,
            borderWidth: 1,
            borderColor: theme.colors.primary,
          }}
        >
          <Text role="caption" color="primary">
            {copy.teammates.bestPair}
          </Text>
          <Text role="title">{best.displayName}</Text>
          <Text color="muted-foreground">{teammateSummary(best, copy, format)}</Text>
        </View>
      ) : bestPair.status === "insufficient_sample" && teammates.length > 0 ? (
        <Text>
          {copy.teammates.noBestPair(bestPair.requiredSharedMatches, bestPair.mostSharedMatches)}
        </Text>
      ) : null}
      <View accessible style={{ gap: theme.spacing[1] }}>
        <Text role="label">{copy.teammates.baseline}</Text>
        <Text color="muted-foreground">
          {[copy.matches(baseline.matches), ...resultTexts(baseline, copy, format)].join(" · ")}
        </Text>
        <Text role="caption" color="muted-foreground">
          {copy.teammates.baselineNote}
        </Text>
      </View>
    </Card>
  );
}

function teammateSummary(teammate: Teammate, copy: PlayerInsightsCopy, format: InsightsFormat) {
  return [
    copy.teammates.together(teammate.sharedMatches),
    ...resultTexts(teammate, copy, format),
  ].join(" · ");
}

function TeammateList({
  teammates,
  selectedId,
  copy,
  format,
  onSelect,
}: {
  teammates: readonly Teammate[];
  selectedId: string | null;
  copy: PlayerInsightsCopy;
  format: InsightsFormat;
  onSelect: (teammateId: string) => void;
}) {
  return (
    <List label={copy.teammates.pick}>
      {teammates.map((teammate) => {
        const summary = teammateSummary(teammate, copy, format);
        return (
          <ListItem
            key={teammate.teammateId}
            title={teammate.displayName}
            description={summary}
            accessibilityLabel={`${teammate.displayName}, ${summary}`}
            accessibilityHint={copy.teammates.pickHint}
            selected={teammate.teammateId === selectedId}
            onPress={() => onSelect(teammate.teammateId)}
          />
        );
      })}
    </List>
  );
}

function TeammateComparison({
  scope,
  period,
  teammateId,
  copy,
}: {
  scope: PlayerPlusScope;
  period: InsightsPeriod | undefined;
  teammateId: string;
  copy: PlayerInsightsCopy;
}) {
  const query = useMyTeammateComparison(scope, period, teammateId);
  return (
    <InsightState query={query} copy={copy} loadingLabel={copy.teammates.loading}>
      {(data) => {
        if (data.status === "ready") return <SharedMatches comparison={data} copy={copy} />;
        // With gaps in EA's window, «not found» is not proof that they never played together.
        const partial = data.scope.coverage.status === "partial";
        return (
          <>
            <EmptyState
              title={partial ? copy.teammates.notFoundPartialTitle : copy.teammates.notFoundTitle}
              description={
                partial
                  ? copy.teammates.notFoundPartialDescription
                  : copy.teammates.notFoundDescription
              }
            />
            <CoverageNotice scope={data.scope} copy={copy} />
          </>
        );
      }}
    </InsightState>
  );
}

const COMMON_METRICS = [
  "rating",
  "goals",
  "assists",
  "passAccuracy",
  "shotConversion",
  "mvps",
] as const;

function SharedMatches({
  comparison,
  copy,
}: {
  comparison: ReadyTeammateComparison;
  copy: PlayerInsightsCopy;
}) {
  const format = insightsFormat(copy);
  const { player, teammate, sharedMatches, sharedPeriod, record, roleMetrics, scope } = comparison;
  const series: RadarSeries[] = [
    { id: "player", radar: player.radar, color: "chart-1" },
    { id: "teammate", radar: teammate.radar, color: "chart-2", dashed: true },
  ];
  const score = (radar: typeof player.radar, attribute: string) =>
    format.number(radar.find((item) => item.attribute === attribute)?.score ?? null);
  const samples = (key: keyof typeof player.stats) => {
    const [own, theirs] = [player.stats[key].sampleCount, teammate.stats[key].sampleCount];
    return own === theirs
      ? copy.sample(own, sharedMatches)
      : `${own} / ${copy.sample(theirs, sharedMatches)}`;
  };

  return (
    <Card title={copy.teammates.comparison(teammate.displayName)}>
      <Text color="muted-foreground">
        {[
          copy.teammates.together(sharedMatches),
          copy.teammates.record(record.wins, record.draws, record.losses),
          format.period(sharedPeriod),
        ].join(" · ")}
      </Text>
      {scope.coverage.status === "partial" ? (
        <CoverageNotice scope={{ ...scope, observedPeriod: null }} copy={copy} />
      ) : null}
      {comparableAttributes(series).length >= 3 ? (
        <RadarChart series={series} labels={copy.attributes} />
      ) : null}
      <ComparisonTable
        title={copy.teammates.attributes}
        name={teammate.displayName}
        copy={copy}
        rows={player.radar.map(({ attribute }) => ({
          label: copy.attributes[attribute],
          own: score(player.radar, attribute),
          theirs: score(teammate.radar, attribute),
          sample: null,
        }))}
      />
      <ComparisonTable
        title={copy.teammates.metrics}
        name={teammate.displayName}
        copy={copy}
        rows={[...COMMON_METRICS, ...roleMetrics].map((key) => ({
          label: copy.teammates.stats[key],
          own: format.stat(player.stats, key),
          theirs: format.stat(teammate.stats, key),
          sample: samples(key),
        }))}
      />
    </Card>
  );
}

interface ComparisonRow {
  readonly label: string;
  readonly own: string;
  readonly theirs: string;
  readonly sample: string | null;
}

/** The radar's text equivalent. The header is visual; every row names both players aloud. */
function ComparisonTable({
  title,
  name,
  rows,
  copy,
}: {
  title: string;
  name: string;
  rows: readonly ComparisonRow[];
  copy: PlayerInsightsCopy;
}) {
  const row = { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] } as const;
  const cell: TextStyle = { flex: 1, textAlign: "right", fontVariant: ["tabular-nums"] };
  const spoken = (value: string) => (value === MISSING ? copy.noData : value);
  return (
    <View style={{ gap: theme.spacing[3] }}>
      <Text role="label" accessibilityRole="header">
        {title}
      </Text>
      <View
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={row}
      >
        <View style={{ flex: 2 }} />
        <Text role="caption" color="chart-1" style={cell}>
          {copy.teammates.you}
        </Text>
        <Text role="caption" color="chart-2" numberOfLines={1} style={cell}>
          {name}
        </Text>
      </View>
      {rows.map(({ label, own, theirs, sample }) => (
        <View
          key={label}
          accessible
          accessibilityLabel={copy.teammates.row(label, spoken(own), name, spoken(theirs), sample)}
          style={row}
        >
          <View style={{ flex: 2 }}>
            <Text>{label}</Text>
            {sample ? (
              <Text role="caption" color="muted-foreground">
                {sample}
              </Text>
            ) : null}
          </View>
          <Text role="label" style={cell}>
            {own}
          </Text>
          <Text role="label" style={cell}>
            {theirs}
          </Text>
        </View>
      ))}
    </View>
  );
}
