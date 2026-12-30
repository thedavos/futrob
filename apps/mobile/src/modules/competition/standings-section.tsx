import { useState } from "react";
import { View } from "react-native";
import type { CompetitionStandingTableDto, NextEncounterDto } from "@futrob/api-contracts";
import { playoffCut, standingsTableRows, type StandingsTableRow } from "@futrob/sdk";
import { ClubMark } from "@/ui/player-art";
import { theme } from "@/theme/theme";
import { Icon, Button, List, Text } from "@/ui";
import { useCompetitionCopy } from "./competition-read-frame";
/** One table: a league or Swiss stage, or one group with its own positions and cut (#359). */
export function StandingsSection({
  showNotice,
  next,
  table,
  names,
}: {
  showNotice: boolean;
  table: CompetitionStandingTableDto;
  next?: NextEncounterDto;
  names: ReadonlyMap<string, string> | undefined;
}) {
  const copy = useCompetitionCopy();
  const cut = playoffCut(table);
  const [expanded, setExpanded] = useState(false);
  const rows = standingsTableRows(table, names);
  const condensed = table.stageKind === "league" && rows.length > 5 && !expanded;
  const title = table.groupLabel ? copy.standings.groupTitle(table.groupLabel) : null;
  return (
    <View style={{ gap: theme.spacing[3] }}>
      {title ? (
        <Text role="subtitle" accessibilityRole="header">
          {title}
        </Text>
      ) : null}
      <List label={title ?? copy.standings.title}>
        <StandingsHeader />
        {(condensed ? rows.slice(0, 5) : rows).map((row) => (
          <StandingsRow next={next} key={row.row.teamId} row={row} />
        ))}
      </List>
      {showNotice ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 }}>
          <Icon name="info" size={18} />
          <Text
            role="small"
            color="muted-foreground"
            style={{ flex: 1, fontFamily: theme.fontFamily.regular }}
          >
            {copy.locale === "es"
              ? "Solo se incluyen resultados oficiales aprobados."
              : "Only approved official results are included."}
          </Text>
        </View>
      ) : null}
      {table.stageKind === "league" && rows.length > 5 ? (
        <Button
          variant="ghost"
          accent
          endIcon="chevron-right"
          style={{ alignSelf: "flex-start", marginVertical: -8 }}
          label={
            copy.locale === "es"
              ? expanded
                ? "Ver menos"
                : "Ver clasificación completa"
              : expanded
                ? "Show less"
                : "Full standings"
          }
          onPress={() => setExpanded(!expanded)}
        />
      ) : null}
      {cut !== null ? (
        <Text role="caption" color="muted-foreground">
          {table.stageKind === "groups"
            ? copy.standings.groupCut(cut)
            : copy.standings.playoffCut(cut)}
        </Text>
      ) : null}
    </View>
  );
}

const NUMBER_COLUMN = {
  width: 24,

  textAlign: "center" as const,
  fontVariant: ["tabular-nums" as const],
};

function StandingsHeader() {
  const {
    standings: { columns },
    locale,
  } = useCompetitionCopy();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={rowStyle}
    >
      <Text role="smallStrong" style={{ flex: 1, paddingLeft: 22 }}>
        {locale === "es" ? "Equipo" : "Team"}
      </Text>
      {[columns.played, columns.goalDifference, columns.points].map((label) => (
        <Text
          key={label}
          role={label === columns.points ? "smallStrong" : "small"}
          color={label === columns.points ? "foreground" : "muted-foreground"}
          style={NUMBER_COLUMN}
        >
          {label}
        </Text>
      ))}
    </View>
  );
}

export const rowStyle = {
  minHeight: 47,
  flexDirection: "row" as const,
  alignItems: "center" as const,
  gap: theme.spacing[2],
  paddingHorizontal: 14,
  paddingVertical: theme.spacing[2],
};

function StandingsRow({
  next,
  row: { row, teamName, lastAboveCut },
}: {
  next?: NextEncounterDto;
  row: StandingsTableRow;
}) {
  const copy = useCompetitionCopy();
  const team = teamName ?? copy.standings.teamUnresolved;
  const side = next && [next.home, next.away].find((item) => item.teamId === row.teamId);
  const withdrawn = row.swiss?.withdrawn === true;
  return (
    <View
      accessible
      accessibilityLabel={`${copy.standings.row({
        position: row.position,
        team,
        played: row.played,
        goalDifference: row.goalDifference,
        points: row.points,
      })}${withdrawn ? `. ${copy.standings.withdrawn}` : ""}`}
      style={[
        rowStyle,
        lastAboveCut ? { borderBottomWidth: 2, borderBottomColor: theme.colors.primary } : null,
      ]}
    >
      <Text role="small" color="muted-foreground" style={{ width: 14 }}>
        {row.position}
      </Text>
      <ClubMark club={side ?? { name: team }} size={side?.externalClub?.imageUrl ? 26 : 40} />
      <View style={{ flex: 1 }}>
        <Text
          role="smallStrong"
          numberOfLines={1}
          color={teamName ? "foreground" : "muted-foreground"}
        >
          {team}
        </Text>
        {withdrawn ? (
          <Text role="caption" color="muted-foreground">
            {copy.standings.withdrawn}
          </Text>
        ) : null}
      </View>
      <Text role="small" color="muted-foreground" style={NUMBER_COLUMN}>
        {row.played}
      </Text>
      <Text role="small" color="muted-foreground" style={NUMBER_COLUMN}>
        {row.goalDifference > 0 ? "+" : ""}
        {row.goalDifference}
      </Text>
      <Text role="smallStrong" style={NUMBER_COLUMN}>
        {row.points}
      </Text>
    </View>
  );
}
