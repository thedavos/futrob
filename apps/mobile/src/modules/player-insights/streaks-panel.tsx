import { useState } from "react";
import { Pressable, View } from "react-native";
import { theme } from "@/theme/theme";
import { List, ListItem, Icon, Card, Text } from "@/ui";
import { CoverageNotice, StatGrid } from "./insight-parts";
import { insightsFormat, MISSING, type InsightsFormat } from "./insights-format";
import type { PlayerInsightsCopy } from "./player-insights-copy";
import type { ReadyInsights } from "./player-insights-types";

type ReadyStreaks = Extract<ReadyInsights["streaks"], { status: "ready" }>;
type Streak = ReadyStreaks["wins"]["longest"];

const streakIcons = {
  wins: "competitions",
  scoring: "matches",
  assisting: "team",
} as const;
const kinds = ["wins", "scoring", "assisting"] as const;

/** Streaks observed in EA's recent window and how much the rating moves around its mean. */
export function StreaksPanel({
  standalone,
  insights: { streaks, consistency, scope },
  evolution,
  copy,
}: {
  standalone: boolean;
  insights: ReadyInsights;
  evolution: (header?: React.ReactNode) => React.ReactNode;
  copy: PlayerInsightsCopy;
}) {
  const format = insightsFormat(copy);
  const s = copy.streaks;
  const [expanded, setExpanded] = useState(false);
  const collapsible =
    standalone &&
    streaks.status === "ready" &&
    consistency.status === "ready" &&
    scope.coverage.status === "complete";
  return (
    <>
      {consistency.status === "ready"
        ? evolution(
            <>
              <Text role="title">
                {copy.locale.startsWith("es") ? "Variación del rating" : "Rating variation"}
              </Text>
              <Text role="score">
                ±{consistency.deviation.toLocaleString(copy.locale, { maximumFractionDigits: 2 })}
              </Text>
              <Text role="small" color="muted-foreground">
                {s.formula}
              </Text>
            </>,
          )
        : evolution()}
      {streaks.status === "ready" ? (
        <>
          {collapsible ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={s.title}
              accessibilityState={{ expanded }}
              onPress={() => setExpanded(!expanded)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                minHeight: 44,
                marginVertical: -10,
              }}
            >
              <Text role="title">{s.title}</Text>
              <View style={{ transform: [{ rotate: expanded ? "180deg" : "0deg" }] }}>
                <Icon name="chevron-down" size={18} />
              </View>
            </Pressable>
          ) : (
            <Text role="title">{s.title}</Text>
          )}
          <List>
            {kinds.map((kind) => {
              const current = describeStreak(streaks[kind].current, copy, format);
              return (
                <ListItem
                  key={kind}
                  leading={<Icon name={streakIcons[kind]} size={22} />}
                  title={s.kinds[kind]}
                  description={s.current}
                  trailing={
                    <Text
                      role="strong"
                      accessibilityLabel={`${s.current}: ${current.value}, ${current.hint}`}
                    >
                      {current.value}
                    </Text>
                  }
                />
              );
            })}
          </List>
        </>
      ) : null}
      {!collapsible || expanded ? (
        <>
          <Card title={s.consistency}>
            {consistency.status === "ready" ? (
              <>
                <Text role="title">{s.deviation(format.number(consistency.deviation))}</Text>
                <StatGrid
                  stats={[
                    { label: s.mean, value: format.number(consistency.mean) },
                    {
                      label: s.range,
                      value: `${format.number(consistency.lowest)} – ${format.number(consistency.highest)}`,
                    },
                    { label: s.sampleLabel, value: s.ratings(consistency.sampleCount) },
                  ]}
                />
              </>
            ) : (
              <Text>
                {consistency.status === "missing_data"
                  ? s.missing
                  : s.insufficient(consistency.sampleCount, consistency.required)}
              </Text>
            )}
          </Card>
          <Card title={s.title}>
            <Text color="muted-foreground">{s.recent}</Text>
            <CoverageNotice scope={scope} copy={copy} />
            {streaks.status === "ready" ? (
              kinds.map((kind) => (
                <View key={kind} style={{ gap: theme.spacing[2] }}>
                  <Text role="label" accessibilityRole="header">
                    {s.kinds[kind]}
                  </Text>
                  <StatGrid
                    stats={[
                      {
                        label: s.longest,
                        ...describeStreak(streaks[kind].longest, copy, format),
                      },
                    ]}
                  />
                </View>
              ))
            ) : (
              <Text>{s.unavailable[streaks.reason]}</Text>
            )}
          </Card>
        </>
      ) : null}
    </>
  );
}

/** `null` is an unknown streak; length 0 is a known absence of one. */
function describeStreak(streak: Streak, copy: PlayerInsightsCopy, format: InsightsFormat) {
  if (!streak) return { value: MISSING, hint: copy.streaks.unknown };
  if (streak.length === 0) return { value: "0", hint: copy.streaks.none };
  const length = copy.matches(streak.length);
  return {
    value: String(streak.length),
    hint: [
      streak.atLeast ? copy.streaks.atLeast(length) : length,
      streak.from && streak.to ? format.period({ from: streak.from, to: streak.to }) : null,
    ]
      .filter(Boolean)
      .join(" · "),
  };
}
