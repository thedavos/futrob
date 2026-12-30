import { AppearanceStats } from "@/modules/player-home/appearance-stats";
import { useSessionUser } from "@/modules/identity/use-session-user";
import { useState } from "react";
import { Pressable, View } from "react-native";
import type { MatchRoster, ProviderPlayerMatchStatsDto } from "@futrob/sdk";
import { playerInsightsCopy } from "@/modules/player-insights/player-insights-copy";
import { theme } from "@/theme/theme";
import { Card, Icon, List, ListItem, Text } from "@/ui";
import { Avatar, MvpBadge } from "@/ui/player-art";
import { assistCount } from "./match-day";
import type { playerSpaceCopy } from "./player-space-copy";

type Copy = ReturnType<typeof playerSpaceCopy>;
type AppearanceProps = { appearance: ProviderPlayerMatchStatsDto; copy: Copy };

export function AppearanceSummary({ appearance, copy }: AppearanceProps) {
  const es = copy.locale.startsWith("es");
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text role="strong" style={{ flexShrink: 1 }}>
          {appearance.displayName}
        </Text>
        {appearance.isMvp ? <MvpBadge /> : null}
        <Text role="small" color="muted-foreground" style={{ marginLeft: "auto" }}>
          {positionLabel(appearance.position, copy)}
        </Text>
      </View>
      <AppearanceStats appearance={appearance} language={es ? "es" : "en"} />
    </Card>
  );
}

function positionLabel(position: string | null, copy: Copy) {
  if (!position) return undefined;
  const roles = playerInsightsCopy(copy.locale.startsWith("es") ? "es" : "en").roles;
  switch (position.toUpperCase()) {
    case "FORWARD":
    case "ST":
    case "ATT":
      return roles.attack;
    case "MIDFIELDER":
    case "MID":
      return roles.midfield;
    case "DEFENDER":
    case "DEF":
      return roles.defense;
    case "GOALKEEPER":
    case "POR":
    case "GK":
      return copy.locale.startsWith("es") ? "Portero" : roles.goalkeeper;
    default:
      return position;
  }
}

function formatRating(rating: number | null, copy: Copy): string | null {
  return rating === null
    ? null
    : new Intl.NumberFormat(copy.locale, { maximumFractionDigits: 1 }).format(rating);
}

/** The player's own line. Unknown values stay «—»; they are never shown as zero. */
export function AppearanceCard({ appearance, copy }: AppearanceProps) {
  const value = (number: number | null) =>
    number === null ? copy.match.unknown : new Intl.NumberFormat(copy.locale).format(number);
  const rows: [string, string][] = [
    [copy.match.stats.minutes, value(appearance.minutesPlayed)],
    [copy.match.stats.goals, value(appearance.goals)],
    [copy.match.stats.assists, value(appearance.assists)],
    [copy.match.stats.shots, value(appearance.shots)],
    [
      copy.match.stats.passes,
      appearance.passesMade === null || appearance.passAttempts === null
        ? copy.match.unknown
        : `${appearance.passesMade}/${appearance.passAttempts}`,
    ],
    [
      copy.match.stats.tackles,
      appearance.tacklesMade === null || appearance.tackleAttempts === null
        ? copy.match.unknown
        : `${appearance.tacklesMade}/${appearance.tackleAttempts}`,
    ],
    [copy.match.stats.saves, value(appearance.saves)],
    [copy.match.stats.rating, formatRating(appearance.rating, copy) ?? copy.match.unknown],
  ];
  return (
    <Card
      title={
        appearance.isMvp ? `${copy.match.yourMatch} · ${copy.match.mvp}` : copy.match.yourMatch
      }
    >
      {rows.map(([label, display]) => (
        <View
          key={label}
          accessible
          accessibilityLabel={`${label}: ${display}`}
          style={{ flexDirection: "row", justifyContent: "space-between", gap: theme.spacing[3] }}
        >
          <Text color="muted-foreground">{label}</Text>
          <Text role="label" style={{ fontVariant: ["tabular-nums"] }}>
            {display}
          </Text>
        </View>
      ))}
    </Card>
  );
}

type Rosters = readonly MatchRoster[];
export function Lineups({
  appearance,
  teams,
  copy,
  clubMark,
}: {
  appearance?: ProviderPlayerMatchStatsDto;
  teams: Rosters;
  copy: Copy;
  clubMark: (side: Rosters[number]["side"]) => React.ReactNode;
}) {
  const user = useSessionUser();
  const [selected, setSelected] = useState(0);
  const [mode, setMode] = useState<"team" | "choose" | "all">("team");
  const choosing = mode === "choose";
  const expanded = mode === "all";
  const es = copy.locale.startsWith("es");
  return (
    <>
      {teams.map((roster, index) => {
        const active = index === selected;
        if (!expanded && !active && !choosing) return null;
        return (
          <View key={roster.side} style={{ gap: 8, marginTop: -10 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={roster.name}
              accessibilityState={{ expanded: choosing, selected: active }}
              onPress={() => {
                setSelected(index);
                setMode(active && mode === "team" ? "choose" : "team");
              }}
              style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44 }}
            >
              {clubMark(roster.side)}
              <Text role="strong" style={{ flex: 1, paddingTop: 2 }}>
                {roster.name}
              </Text>
              <Icon name={choosing && active ? "check" : "chevron-down"} size={18} />
            </Pressable>
            {!choosing ? (
              <List>
                {roster.players.map((player) => (
                  <ListItem
                    key={player.externalPlayerId}
                    size="two-line"
                    tabular
                    leading={
                      <Avatar
                        name={
                          appearance?.externalClubId === player.externalClubId &&
                          appearance.externalPlayerId === player.externalPlayerId &&
                          user?.name
                            ? user.name
                            : player.displayName
                        }
                      />
                    }
                    trailing={
                      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                        {player.isMvp ? <MvpBadge /> : null}
                        <Text role="strong" tabular>
                          {formatRating(player.rating, copy) ?? "—"}
                        </Text>
                      </View>
                    }
                    title={player.displayName}
                    description={
                      player.goals || player.assists
                        ? [
                            player.goals ? copy.matches.goals(player.goals) : null,
                            player.assists ? assistCount(player.assists, copy) : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")
                        : positionLabel(player.position, copy)
                    }
                  />
                ))}
              </List>
            ) : null}
          </View>
        );
      })}
      {!choosing ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setMode(expanded ? "team" : "all")}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            minHeight: 44,
            marginVertical: -12,
          }}
        >
          <Text color="primary" role="link">
            {expanded
              ? es
                ? "Ver menos"
                : "Show less"
              : es
                ? "Ver plantilla completa"
                : "Show full line-up"}
          </Text>
          <Icon name="chevron-right" color="primary" size={16} />
        </Pressable>
      ) : null}
    </>
  );
}
