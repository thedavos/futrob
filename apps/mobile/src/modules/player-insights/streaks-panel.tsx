import { View } from "react-native";
import { theme } from "@/theme/theme";
import { Card, Text } from "@/ui";
import { CoverageNotice, StatGrid } from "./insight-parts";
import { insightsFormat, MISSING, type InsightsFormat } from "./insights-format";
import type { PlayerInsightsCopy } from "./player-insights-copy";
import type { ReadyInsights } from "./player-insights-types";

type ReadyStreaks = Extract<ReadyInsights["streaks"], { status: "ready" }>;
type Streak = ReadyStreaks["wins"]["longest"];

/** Streaks observed in EA's recent window and how much the rating moves around its mean. */
export function StreaksPanel({
  insights: { streaks, consistency, scope },
  copy,
}: {
  insights: ReadyInsights;
  copy: PlayerInsightsCopy;
}) {
  const format = insightsFormat(copy);
  const s = copy.streaks;
  return (
    <>
      <Card title={s.title}>
        <Text color="muted-foreground">{s.recent}</Text>
        <CoverageNotice scope={scope} copy={copy} />
        {streaks.status === "ready" ? (
          (["wins", "scoring", "assisting"] as const).map((kind) => (
            <View key={kind} style={{ gap: theme.spacing[2] }}>
              <Text role="label" accessibilityRole="header">
                {s.kinds[kind]}
              </Text>
              <StatGrid
                stats={(["current", "longest"] as const).map((which) => ({
                  label: s[which],
                  ...describeStreak(streaks[kind][which], copy, format),
                }))}
              />
            </View>
          ))
        ) : (
          <Text>{s.unavailable[streaks.reason]}</Text>
        )}
      </Card>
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
            <Text role="caption" color="muted-foreground">
              {s.formula}
            </Text>
          </>
        ) : (
          <Text>
            {consistency.status === "missing_data"
              ? s.missing
              : s.insufficient(consistency.sampleCount, consistency.required)}
          </Text>
        )}
      </Card>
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
