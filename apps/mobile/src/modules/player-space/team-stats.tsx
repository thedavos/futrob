import { useState } from "react";
import { View } from "react-native";
import { matchTeamStats, type MatchRoster } from "@futrob/sdk";
import { Card, Tabs, Text } from "@/ui";
import { Meter } from "@/ui/player-art";
import type { playerSpaceCopy } from "./player-space-copy";

type Copy = ReturnType<typeof playerSpaceCopy>;
type Metric = keyof ReturnType<typeof matchTeamStats>;
const filters = ["all", "attack", "pass", "defense"] as const;
type Filter = (typeof filters)[number];
const metrics = [
  ["goals", "attack"],
  ["shots", "attack"],
  ["passesMade", "pass"],
  ["passAccuracy", "pass"],
  ["tacklesMade", "defense"],
  ["redCards", "defense"],
  ["yellowCards", "defense"],
  ["assists", "attack"],
] as const satisfies readonly [Metric, Exclude<Filter, "all">][];

export function TeamStats({
  teams,
  copy,
  summary = false,
}: {
  teams: readonly MatchRoster[];
  copy: Copy;
  summary?: boolean;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const stats = teams.map(matchTeamStats);
  const visible = summary
    ? metrics.slice(0, 4)
    : metrics.filter(([, group]) => filter === "all" || group === filter);
  const labels = {
    ...copy.match.stats,
    passAccuracy: copy.match.passAccuracy,
    passesMade: copy.match.stats.passes,
    tacklesMade: copy.match.stats.tackles,
  };
  return (
    <Card style={{ gap: 12 }} title={copy.match.comparison}>
      {!summary ? (
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          {teams.map((team) => (
            <Text key={team.side} role="label" style={{ flexShrink: 1 }}>
              {team.name}
            </Text>
          ))}
        </View>
      ) : null}
      {!summary ? (
        <Tabs<Filter>
          variant="pills"
          stretch
          label={copy.match.filterStats}
          items={filters.map((id) => ({
            id,
            label: id === "all" ? copy.match.allStats : copy.statistics.categories[id],
          }))}
          value={filter}
          onChange={setFilter}
        />
      ) : null}
      {visible.map(([key]) => {
        const totals = stats.map((team) => team[key]);
        const format = (value: number | null | undefined) =>
          value == null
            ? "—"
            : key === "passAccuracy"
              ? Math.round(value * 100) + " %"
              : String(value);
        const [left, right] = totals;
        const label = labels[key];
        return (
          <View
            key={key}
            accessible
            accessibilityLabel={
              label + ": " + teams.map((team, i) => team.name + " " + format(totals[i])).join(", ")
            }
            style={{ gap: 7, marginTop: key === "goals" ? 2 : 0 }}
          >
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text role="strong">{format(left)}</Text>
              <Text role="small" color="muted-foreground">
                {label}
              </Text>
              <Text role="strong">{format(right)}</Text>
            </View>
            {left != null && right != null ? (
              <View style={{ flexDirection: "row", gap: 8 }}>
                {[left, right].map((value, i) => (
                  <View key={i} style={{ flex: 1, transform: [{ scaleX: i ? 1 : -1 }] }}>
                    <Meter
                      secondary={i === 1}
                      value={
                        key === "passAccuracy"
                          ? value * 100
                          : (100 * value) / Math.max(left, right, 1)
                      }
                    />
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        );
      })}
      {!summary ? (
        <Text role="caption" color="muted-foreground">
          {copy.match.statsSource}
        </Text>
      ) : null}
    </Card>
  );
}
