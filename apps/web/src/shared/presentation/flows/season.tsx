import { useState } from "react";
import { applyStyles } from "@futrob/ui";
import type { RankingKindDto } from "@futrob/api-contracts";
import { CompetitionTeamStatsPageView } from "@/modules/statistics/presentation/competition-team-stats/competition-team-stats-page.tsx";
import {
  DEFAULT_TEAM_STATS_VIEW,
  DEFAULT_TEAM_STATS_SORT,
  type TeamStatsSort,
  type TeamStatsView,
} from "@/modules/statistics/presentation/competition-team-stats/competition-team-stats-model.ts";
import {
  completeTeamStatsFixture,
  TEAM_NAMES,
} from "@/modules/statistics/presentation/competition-team-stats/competition-team-stats.fixtures.ts";
import { CompetitionRankingsPageView } from "@/modules/statistics/presentation/competition-rankings/competition-rankings-page.tsx";
import {
  rankingNamesFixture,
  rankingsFixture,
} from "@/modules/statistics/presentation/competition-rankings/competition-rankings.fixtures.ts";
import { TeamPerformancePageView } from "@/modules/statistics/presentation/team-performance/team-performance-page.tsx";
import {
  TEAM_PERFORMANCE_TEAMS,
  teamPerformanceRankingFixture,
} from "@/modules/statistics/presentation/team-performance/team-performance.fixtures.ts";
import { CompetitionFixturePageView } from "@/modules/scheduling/presentation/competition-fixture-page.tsx";
import { competitionFixturePageState } from "@/modules/scheduling/presentation/competition-fixture-state.ts";
import { FIXTURE_CALENDAR_NOW } from "@/modules/scheduling/presentation/fixture-calendar.fixtures.ts";
import { swissFixture } from "@/modules/scheduling/presentation/competition-fixture.fixtures.ts";
import { Action, Actions, Menu, Panel, styles } from "./controls.tsx";
import { profiles, useFlow } from "./session.tsx";

const season = profiles.Organizer.home + "/competitions/season";
const scope = { organizationId: "org-story", competitionId: "season" };
export const analysisPath = season + "/stats";
export const swissPath = season + "/fixture";

// These comparisons use the populated season from the corresponding Product stories.
export function Season({ path }: { path: string }) {
  const { go } = useFlow();
  const [view, setView] = useState<TeamStatsView>(DEFAULT_TEAM_STATS_VIEW);
  const [sort, setSort] = useState<TeamStatsSort>(DEFAULT_TEAM_STATS_SORT);
  const [kind, setKind] = useState<RankingKindDto>("scorer");
  if (path === swissPath) return <SwissCalendar />;
  if (path.endsWith("/standings") || path === season)
    return (
      <Panel title="Temporada de ejemplo">
        <Menu
          items={[
            ["Estadísticas por equipo", analysisPath],
            ["Rendimiento", season + "/team-performance"],
            ["Rankings", season + "/rankings"],
            ["Calendario suizo", swissPath],
          ]}
        />
      </Panel>
    );
  if (path.endsWith("/rankings"))
    return (
      <>
        <CompetitionRankingsPageView
          {...scope}
          rankingKind={kind}
          onRankingKindChange={setKind}
          state={{
            kind: "ready",
            data: rankingsFixture,
            names: { status: "ready", names: rankingNamesFixture, restricted: "none" },
            refreshRetry: null,
          }}
        />
        <Action onClick={() => go(season)}>Volver a la temporada</Action>
      </>
    );
  if (path.endsWith("/team-performance"))
    return (
      <>
        <TeamPerformancePageView
          {...scope}
          names={{ kind: "ready", teams: TEAM_PERFORMANCE_TEAMS }}
          state={{ kind: "ready", ranking: teamPerformanceRankingFixture() }}
        />
        <Action onClick={() => go(season + "/rankings")}>Ver rankings de jugadores</Action>
      </>
    );
  return (
    <>
      <CompetitionTeamStatsPageView
        {...scope}
        view={view}
        sort={sort}
        onSortChange={setSort}
        onViewChange={setView}
        names={{ kind: "ready", names: TEAM_NAMES, refreshFailed: null }}
        state={{ kind: "ready", teams: completeTeamStatsFixture, refreshFailed: null }}
      />
      <Action onClick={() => go(season + "/team-performance")}>Comparar rendimiento</Action>
    </>
  );
}

function SwissCalendar() {
  const { league, update, go } = useFlow();
  const fixture = league.swiss ?? swissFixture.fixture;
  if (!fixture) return null;
  const state = competitionFixturePageState({
    data: { ...swissFixture, fixture },
    failed: false,
    refused: false,
    retry: () => undefined,
    canManageSwiss: true,
  });
  return (
    <div {...applyStyles(styles.stack)}>
      <CompetitionFixturePageView
        {...scope}
        now={FIXTURE_CALENDAR_NOW}
        state={state}
        commands={{
          // No generation or editing controls on an existing Swiss stage.
          preview: async () => ({ fixture, teams: swissFixture.teams }),
          generate: async () => undefined,
          editEncounter: async () => undefined,
          withdraw: async (_id, { teamId, reason }) => {
            const name = swissFixture.teams.find((t) => t.teamId === teamId)?.name;
            update(
              {
                swiss: {
                  ...fixture,
                  withdrawnTeamIds: [...(fixture.withdrawnTeamIds ?? []), teamId],
                },
              },
              "Retiro de " + name + " · " + reason,
            );
          },
          closeRound: async (_id, number, { reason }) => {
            const stages = fixture.stages.map((stage) => ({
              ...stage,
              rounds: stage.rounds.map((round) =>
                round.number !== number
                  ? round
                  : {
                      ...round,
                      encounters: round.encounters.map((game) =>
                        game.away.kind === "bye"
                          ? game
                          : { ...game, closedWithoutResult: true as const },
                      ),
                    },
              ),
            }));
            update({ swiss: { ...fixture, stages } }, "Ronda " + number + " cerrada · " + reason);
          },
        }}
      />
      <Actions>
        <Action onClick={() => go(profiles.Organizer.home + "/settings/audit")}>
          Consultar auditoría
        </Action>
      </Actions>
    </div>
  );
}
