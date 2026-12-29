import { StandingsSection, rowStyle } from "./standings-section";
import { useNextEncounter } from "@/modules/player-space/player-space-data";
import { Avatar } from "@/ui/player-art";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import type { RankingKindDto, RankingRowDto } from "@futrob/api-contracts";
import {
  DEFAULT_RANKING_KIND,
  RANKING_KINDS,
  rankingNamesFromSnapshots,
  rankingPlayerName,
  rankingTeamIds,
  selectRankingSnapshot,
  standingsAreEmpty,
  standingsTableKey,
  standingsTables,
  standingsTeamNamesFromSnapshot,
  swissStandingsProgress,
  type SwissStandingsProgress,
} from "@futrob/sdk";
import { MOBILE_PERMISSION } from "@/modules/authorization/permissions";
import { theme } from "@/theme/theme";
import { EmptyState, List, Tabs, Text } from "@/ui";
import {
  useCompetitionRankings,
  useCompetitionStandings,
  useRankingNames,
  useStandingsTeamNames,
  type CompetitionScope,
  type RankingNamesState,
} from "./competition-queries";
import {
  AccessGate,
  CompetitionStackScreen,
  CompetitionTabScreen,
  ReadState,
  RefreshNotice,
  formatDateTime,
  useCompetitionCopy,
  useCompetitionScope,
} from "./competition-read-frame";

/**
 * «Clasificación» tab. Official standings come from `statistics` (`statistics.read`), so the
 * screen asks `EffectiveAccess` before reading, as the web standings page does.
 */
export function StandingsScreen() {
  const copy = useCompetitionCopy();
  const scope = useCompetitionScope();
  const forbidden = {
    title: copy.standings.forbiddenTitle,
    description: copy.standings.forbiddenDescription,
  };
  return (
    <CompetitionTabScreen section="standings" title={copy.standings.title}>
      <AccessGate
        scope={scope}
        permission={MOBILE_PERMISSION.statisticsRead}
        loadingLabel={copy.standings.loading}
        forbidden={forbidden}
      >
        <StandingsTable scope={scope} forbidden={forbidden} />
      </AccessGate>
    </CompetitionTabScreen>
  );
}

function StandingsTable({
  scope,
  forbidden,
}: {
  scope: CompetitionScope;
  forbidden: { title: string; description: string };
}) {
  const copy = useCompetitionCopy();
  const query = useCompetitionStandings(scope, true);
  const snapshot = query.data && "standings" in query.data ? query.data.standings : null;
  const serverNames = standingsTeamNamesFromSnapshot(snapshot);
  const fallbackNames = useStandingsTeamNames(
    scope,
    !standingsAreEmpty(snapshot) && serverNames === null,
  );
  const names = serverNames ?? fallbackNames;
  const upcoming = useNextEncounter(true).data?.encounter;
  const next =
    upcoming?.competition.id === scope.competitionId &&
    upcoming.competition.organizationId === scope.organizationId
      ? upcoming
      : undefined;
  return (
    <ReadState query={query} copy={copy.standings} forbidden={forbidden}>
      {({ standings }) => {
        if (!standings || standingsAreEmpty(standings)) {
          return (
            <EmptyState
              title={copy.standings.emptyTitle}
              description={copy.standings.emptyDescription}
            />
          );
        }
        const progress = swissStandingsProgress(standings.swiss);
        return (
          <>
            {standingsTables(standings).map((table, index, tables) => (
              <StandingsSection
                showNotice={index === tables.length - 1}
                next={next}
                key={standingsTableKey(table)}
                table={table}
                names={names}
              />
            ))}
            {progress ||
            !standings.tables.some(
              (table) => table.stageKind === "league" && table.rows.length > 5,
            ) ? (
              <Text role="caption" color="muted-foreground">
                {[
                  progress ? swissLine(progress, copy) : null,
                  copy.standings.updated(formatDateTime(standings.updatedAt, copy.locale)),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            ) : null}
          </>
        );
      }}
    </ReadState>
  );
}

function swissLine(
  progress: SwissStandingsProgress,
  copy: ReturnType<typeof useCompetitionCopy>,
): string {
  switch (progress.kind) {
    case "final":
      return copy.standings.swissFinal;
    case "round":
      return copy.standings.swissRound(progress.current, progress.total);
    case "between":
      return copy.standings.swissBetween(progress.completed, progress.total);
  }
}

/** «Rankings»: player rankings by kind, named through each team's roster. */
export function RankingsScreen() {
  const copy = useCompetitionCopy();
  const scope = useCompetitionScope();
  const forbidden = {
    title: copy.rankings.forbiddenTitle,
    description: copy.rankings.forbiddenDescription,
  };
  return (
    <CompetitionStackScreen title={copy.rankings.title}>
      <AccessGate
        scope={scope}
        permission={MOBILE_PERMISSION.statisticsRead}
        loadingLabel={copy.rankings.loading}
        forbidden={forbidden}
      >
        <Rankings scope={scope} forbidden={forbidden} />
      </AccessGate>
    </CompetitionStackScreen>
  );
}

function Rankings({
  scope,
  forbidden,
}: {
  scope: CompetitionScope;
  forbidden: { title: string; description: string };
}) {
  const copy = useCompetitionCopy();
  const [kind, setKind] = useState<RankingKindDto>(DEFAULT_RANKING_KIND);
  const query = useCompetitionRankings(scope, true);
  const response = query.data && "rankings" in query.data ? query.data : null;
  const snapshot = response ? selectRankingSnapshot(response, kind) : null;
  const serverNames = response ? rankingNamesFromSnapshots(response) : null;
  const fallbackNames = useRankingNames(
    scope,
    serverNames === null ? rankingTeamIds(snapshot) : [],
  );
  const names: RankingNamesState = serverNames
    ? {
        status: "ready",
        names: serverNames.names,
        restricted: serverNames.restricted !== "none",
        retry: null,
      }
    : fallbackNames;
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <Tabs
          label={copy.rankings.kinds}
          variant="pills"
          value={kind}
          onChange={setKind}
          items={RANKING_KINDS.map((id) => ({ id, label: copy.rankings.kind[id] }))}
        />
      </ScrollView>
      <ReadState query={query} copy={copy.rankings} forbidden={forbidden}>
        {(response) => {
          if (response.dataSource?.unavailableKinds.includes(kind)) {
            return (
              <EmptyState
                title={copy.rankings.unavailableTitle(copy.rankings.kind[kind])}
                description={copy.rankings.unavailableDescription}
              />
            );
          }
          const selected = selectRankingSnapshot(response, kind);
          if (!selected) {
            return (
              <EmptyState
                title={copy.rankings.notComputedTitle}
                description={copy.rankings.notComputedDescription}
              />
            );
          }
          if (selected.rows.length === 0) {
            return (
              <EmptyState
                title={copy.rankings.emptyTitle}
                description={copy.rankings.emptyDescription}
              />
            );
          }
          return (
            <>
              <Text role="caption" color="muted-foreground">
                {copy.rankings.criterion[kind]}
              </Text>
              <RankingNamesNotice names={names} />
              <List label={copy.rankings.kind[kind]}>
                {selected.rows.map((row) => (
                  <RankingRow key={row.playerProfileId} row={row} kind={kind} names={names} />
                ))}
              </List>
            </>
          );
        }}
      </ReadState>
    </>
  );
}

function RankingNamesNotice({ names }: { names: RankingNamesState }) {
  const copy = useCompetitionCopy();
  if (names.status !== "ready") return null;
  if (names.retry)
    return <RefreshNotice message={copy.rankings.namesError} onRetry={names.retry} />;
  if (names.restricted) {
    return (
      <Text role="caption" color="muted-foreground">
        {copy.rankings.namesRestricted}
      </Text>
    );
  }
  return null;
}

function RankingRow({
  row,
  kind,
  names,
}: {
  row: RankingRowDto;
  kind: RankingKindDto;
  names: RankingNamesState;
}) {
  const copy = useCompetitionCopy();
  const ready = names.status === "ready";
  const player = ready
    ? (rankingPlayerName(names.names, row) ?? copy.rankings.playerUnnamed)
    : copy.rankings.namesLoading;
  const team =
    row.teamId === null
      ? copy.rankings.teamNone
      : ready
        ? (names.names.teams.get(row.teamId) ?? copy.rankings.teamUnnamed)
        : copy.rankings.namesLoading;
  const value = new Intl.NumberFormat(copy.locale, { maximumFractionDigits: 2 }).format(row.value);
  const details = `${team} · ${copy.rankings.matches(row.matchesPlayed)}`;
  return (
    <View
      accessible
      accessibilityLabel={`${row.position}. ${player}, ${details}. ${copy.rankings.metric[kind]}: ${value}`}
      style={rowStyle}
    >
      <Text role="label" style={{ width: 28 }}>
        {row.position}
      </Text>
      <Avatar name={team} size={26} />
      <View style={{ flex: 1, gap: theme.spacing[1] }}>
        <Text role="label" numberOfLines={1}>
          {player}
        </Text>
        <Text role="caption" color="muted-foreground" numberOfLines={1}>
          {details}
        </Text>
      </View>
      <Text role="subtitle">{value}</Text>
    </View>
  );
}
