import { useSessionUser } from "@/modules/identity/use-session-user";
import { theme } from "@/theme/theme";
import { View, type TextStyle } from "react-native";
import { Avatar, Meter } from "@/ui/player-art";
import { Card, Text } from "@/ui";
import type { ReadyTeammateComparison } from "./player-insights-types";
import type { PlayerInsightsCopy } from "./player-insights-copy";
import { insightsFormat, MISSING } from "./insights-format";

export function HeadToHead({
  data,
  copy,
}: {
  data: ReadyTeammateComparison;
  copy: PlayerInsightsCopy;
}) {
  const { player, teammate } = data;
  const user = useSessionUser();
  const format = insightsFormat(copy);
  const rating = new Intl.NumberFormat(copy.locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 17 }}>
        <Avatar name={user?.name || player.displayName} size={40} />
        <Text role="strong" style={{ flex: 1 }} numberOfLines={2}>
          {player.displayName}
        </Text>
        <Text role="strong" style={{ flex: 1, textAlign: "right" }} numberOfLines={2}>
          {teammate.displayName}
        </Text>
        <Avatar name={teammate.displayName} size={40} />
      </View>
      {(["rating", "goals", "assists", "passAccuracy"] as const).map((key) => {
        const [mine, other] = [player, teammate].map(({ stats }) =>
          key === "rating" || key === "passAccuracy" ? stats[key].value : stats[key].total,
        );
        const label =
          key === "goals" || key === "assists" ? copy.report[key] : copy.teammates.stats[key];
        const print = (value: number | null) =>
          key === "passAccuracy"
            ? format.percent(value)
            : key === "rating" && value != null
              ? rating.format(value)
              : format.number(value);
        const max =
          key === "rating" ? 10 : key === "passAccuracy" ? 1 : Math.max(mine ?? 0, other ?? 0, 1);
        return (
          <View key={key} style={{ gap: 7 }}>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <Text role="strong">{print(mine ?? null)}</Text>
              <Text role="small" color="muted-foreground">
                {label}
              </Text>
              <Text role="strong">{print(other ?? null)}</Text>
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              {[mine, other].map((value, i) => (
                <View key={i} style={{ flex: 1, transform: [{ scaleX: i ? 1 : -1 }] }}>
                  {value != null ? <Meter secondary={i === 1} value={(value * 100) / max} /> : null}
                </View>
              ))}
            </View>
          </View>
        );
      })}
    </Card>
  );
}

interface ComparisonRow {
  readonly label: string;
  readonly own: string;
  readonly theirs: string;
  readonly sample: string | null;
  readonly bars?: readonly [number, number] | null;
}

/** Attribute bars and shared match statistics. The header is visual; every row names both players aloud. */
export function ComparisonTable({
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
      {rows.map(({ label, own, theirs, sample, bars }) => (
        <View
          key={label}
          accessible
          accessibilityLabel={copy.teammates.row(label, spoken(own), name, spoken(theirs), sample)}
          style={{ gap: 4 }}
        >
          <View style={row}>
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
          {bars ? (
            <>
              <Meter value={bars[0]} />
              <Meter secondary value={bars[1]} />
            </>
          ) : null}
        </View>
      ))}
    </View>
  );
}
