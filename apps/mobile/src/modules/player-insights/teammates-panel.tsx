import { ComparisonTable, HeadToHead } from "./head-to-head";
import { Avatar, Scene } from "@/ui/player-art";
import { useState } from "react";
import { View } from "react-native";
import { theme } from "@/theme/theme";
import { Button, Card, Dialog, EmptyState, List, ListItem, ListSection, Text } from "@/ui";
import { CoverageNotice, DetailsToggle, InsightState } from "./insight-parts";
import { insightsFormat, MISSING, type InsightsFormat } from "./insights-format";
import type { InsightsPeriod } from "./insights-period";
import type { PlayerInsightsCopy } from "./player-insights-copy";
import type { ReadyInsights, ReadyTeammateComparison } from "./player-insights-types";
import { useMyTeammateComparison, type PlayerPlusScope } from "./player-plus-data";

type Teammate = ReadyInsights["chemistry"]["teammates"][number];

/** Chemistry with each teammate and, once one is chosen, the shared-match comparison. */
export function TeammatesPanel({
  clubName,
  player,
  insights,
  copy,
  scope,
  period,
  teammateId,
  onTeammateChange,
}: {
  clubName?: string;
  player: string;
  insights: ReadyInsights;
  copy: PlayerInsightsCopy;
  scope: PlayerPlusScope;
  period: InsightsPeriod | undefined;
  teammateId: string | null;
  onTeammateChange: (teammateId: string | null) => void;
}) {
  const [showChemistry, setShowChemistry] = useState(false);
  const [picking, setPicking] = useState(false);
  const format = insightsFormat(copy);
  const { teammates } = insights.chemistry;

  const pair = insights.chemistry.bestPair;
  const best =
    pair.status === "ready"
      ? teammates.find((item) => item.teammateId === pair.teammateId)
      : undefined;
  const es = copy.locale.startsWith("es");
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
        {best ? (
          <Scene>
            <Text role="small" color="muted-foreground">
              {clubName && es ? "Mejor pareja" : copy.teammates.bestPair}
            </Text>
            <Text role="heading" tabular>
              {player} + {best.displayName}
            </Text>
            <Text role="score">
              {best.record.winRate === null
                ? MISSING
                : copy.percent(String(Math.round(100 * best.record.winRate)))}
            </Text>
            <Text role="small" tabular>
              {es
                ? `${best.record.wins} victorias en ${best.sharedMatches} partidos juntos`
                : `${best.record.wins} wins in ${best.sharedMatches} games together`}
            </Text>
          </Scene>
        ) : null}
        {teammates.length > 0 ? (
          <ListSection prominent title={es ? "Victorias juntos" : copy.teammates.pick}>
            {picker}
          </ListSection>
        ) : (
          <EmptyState
            title={copy.teammates.emptyTitle}
            description={copy.teammates.emptyDescription}
          />
        )}
        {clubName && best && insights.scope.coverage.status !== "partial" ? (
          <DetailsToggle
            title={copy.teammates.chemistry}
            expanded={showChemistry}
            onToggle={() => setShowChemistry(!showChemistry)}
            label={
              es
                ? "El rating es el tuyo cuando juegas con cada compañero. Toca un nombre para comparar."
                : "Ratings show how you play with each teammate. Tap a name to compare."
            }
          />
        ) : null}
        {!clubName || !best || insights.scope.coverage.status === "partial" || showChemistry ? (
          <Chemistry insights={insights} copy={copy} format={format} />
        ) : null}
      </>
    );
  }
  return (
    <>
      <TeammateComparison
        clubName={clubName}
        key={teammateId}
        onPick={teammates.length ? () => setPicking(true) : undefined}
        scope={scope}
        period={period}
        teammateId={teammateId}
        copy={copy}
      />
      {!clubName ? (
        <View style={{ gap: theme.spacing[2] }}>
          <Button
            variant="ghost"
            label={copy.teammates.clear}
            onPress={() => onTeammateChange(null)}
          />
        </View>
      ) : null}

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
  return (
    <Card title={copy.teammates.chemistry}>
      <Text color="muted-foreground">{copy.teammates.chemistryDescription}</Text>
      <CoverageNotice scope={scope} copy={copy} />
      {bestPair.status === "insufficient_sample" && teammates.length > 0 ? (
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
            tabular
            leading={<Avatar name={teammate.displayName} />}
            title={teammate.displayName}
            description={[
              copy.matches(teammate.sharedMatches),
              copy.report.ratingValue(format.number(teammate.ownRating.value)),
            ].join(" · ")}
            trailing={
              <Text role="strong" tabular>
                {teammate.record.winRate == null
                  ? MISSING
                  : copy.percent(String(Math.round(100 * teammate.record.winRate)))}
              </Text>
            }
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
  clubName,
  onPick,
  scope,
  period,
  teammateId,
  copy,
}: {
  scope: PlayerPlusScope;
  period: InsightsPeriod | undefined;
  teammateId: string;
  clubName?: string;
  onPick?: () => void;
  copy: PlayerInsightsCopy;
}) {
  const query = useMyTeammateComparison(scope, period, teammateId);
  return (
    <InsightState query={query} copy={copy} loadingLabel={copy.teammates.loading}>
      {(data) => {
        if (data.status === "ready")
          return (
            <SharedMatches clubName={clubName} onPick={onPick} comparison={data} copy={copy} />
          );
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
  clubName,
  onPick,
  comparison,
  copy,
}: {
  comparison: ReadyTeammateComparison;
  clubName?: string;
  onPick?: () => void;
  copy: PlayerInsightsCopy;
}) {
  const format = insightsFormat(copy);
  const [expanded, setExpanded] = useState(false);
  const { player, teammate, sharedMatches, sharedPeriod, record, roleMetrics, scope } = comparison;
  const samples = (key: keyof typeof player.stats) => {
    const [own, theirs] = [player.stats[key].sampleCount, teammate.stats[key].sampleCount];
    return own === theirs
      ? copy.sample(own, sharedMatches)
      : `${own} / ${copy.sample(theirs, sharedMatches)}`;
  };

  return (
    <>
      {clubName && scope.coverage.status !== "partial" ? (
        <DetailsToggle
          variant="subtitle"
          title={copy.teammates.comparison(teammate.displayName)}
          label={
            copy.teammates.together(sharedMatches) +
            (copy.locale.startsWith("es") ? " en " : " for ") +
            clubName
          }
          expanded={expanded}
          onToggle={() => setExpanded(!expanded)}
        />
      ) : (
        <Text color="muted-foreground">{copy.teammates.together(sharedMatches)}</Text>
      )}
      <HeadToHead data={comparison} copy={copy} />
      {onPick ? <Button variant="outline" label={copy.teammates.change} onPress={onPick} /> : null}
      {!clubName || expanded || scope.coverage.status === "partial" ? (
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
          <ComparisonTable
            title={copy.teammates.attributes}
            name={teammate.displayName}
            copy={copy}
            rows={player.radar.map(({ attribute, score }) => {
              const other =
                teammate.radar.find((item) => item.attribute === attribute)?.score ?? null;
              return {
                label: copy.attributes[attribute],
                own: format.number(score),
                theirs: format.number(other),
                sample: null,
                bars: score !== null && other !== null ? ([score, other] as const) : null,
              };
            })}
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
      ) : null}
    </>
  );
}
