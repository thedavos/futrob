import { useState } from "react";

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
import {
  FIXTURE_CALENDAR_NOW,
  leagueFixture,
} from "@/modules/scheduling/presentation/fixture-calendar.fixtures.ts";
import { swissFixture } from "@/modules/scheduling/presentation/competition-fixture.fixtures.ts";

import { profiles, useFlow } from "./session.tsx";

const season = profiles.Organizer.home + "/competitions/season";
const scope = { organizationId: "org-story", competitionId: "season" };

export const swissPath = season + "/fixture";

// These comparisons use the populated season from the corresponding Product stories.
export function Season({ path }: { path: string }) {
  const [view, setView] = useState<TeamStatsView>(DEFAULT_TEAM_STATS_VIEW);
  const [sort, setSort] = useState<TeamStatsSort>(DEFAULT_TEAM_STATS_SORT);
  const [kind, setKind] = useState<RankingKindDto>("scorer");
  if (path.endsWith("/fixture") || path === "/schedule")
    return <Calendar swiss={path === swissPath} />;
  if (path.endsWith("/rankings"))
    return (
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
    );
  if (path.endsWith("/team-performance"))
    return (
      <TeamPerformancePageView
        {...scope}
        names={{ kind: "ready", teams: TEAM_PERFORMANCE_TEAMS }}
        state={{ kind: "ready", ranking: teamPerformanceRankingFixture() }}
      />
    );
  return (
    <CompetitionTeamStatsPageView
      {...scope}
      view={view}
      sort={sort}
      onSortChange={setSort}
      onViewChange={setView}
      names={{ kind: "ready", names: TEAM_NAMES, refreshFailed: null }}
      state={{ kind: "ready", teams: completeTeamStatsFixture, refreshFailed: null }}
    />
  );
}

function Calendar({ swiss }: { swiss: boolean }) {
  const { league, update } = useFlow();
  const data = swiss ? swissFixture : leagueFixture;
  const fixture = swiss ? (league.swiss ?? data.fixture) : (league.calendar ?? data.fixture);
  if (!fixture) return null;
  const state = competitionFixturePageState({
    data: {
      ...data,
      fixture: !swiss && league.seed === "new" && !league.calendar ? null : fixture,
    },
    generate: swiss
      ? null
      : {
          format: "league",
          timeZone: fixture.timeZone,
          status: league.stage === "new" ? "draft" : league.stage,
          teamCount: data.teams.length,
        },
    canEdit: !swiss,
    failed: false,
    refused: false,
    retry: () => undefined,
    canManageSwiss: swiss,
  });
  return (
    <CompetitionFixturePageView
      organizationId={scope.organizationId}
      competitionId={swiss ? scope.competitionId : "competition-1"}
      now={FIXTURE_CALENDAR_NOW}
      state={state}
      commands={{
        preview: async (body) => ({
          fixture: {
            ...fixture,
            generationVersion: body.generationVersion,
            homeAndAway: body.homeAndAway,
          },
          teams: data.teams,
        }),
        generate: async (body) =>
          update(
            {
              calendar: {
                ...fixture,
                generationVersion: body.generationVersion,
                homeAndAway: body.homeAndAway,
              },
              kickoff: body.startsAt,
            },
            { action: "scheduling.fixture_generated", reason: "Calendario generado" },
          ),
        editEncounter: async (_, id, body) => {
          const stages = fixture.stages.map((stage) => ({
            ...stage,
            rounds: stage.rounds.map((round) => ({
              ...round,
              encounters: round.encounters.map((game) =>
                game.id !== id
                  ? game
                  : {
                      ...game,
                      scheduledStartAt: body.scheduledStartAt ?? game.scheduledStartAt,
                      home: body.homeTeamId
                        ? { kind: "team" as const, teamId: body.homeTeamId }
                        : game.home,
                      away: body.awayTeamId
                        ? { kind: "team" as const, teamId: body.awayTeamId }
                        : game.away,
                    },
              ),
            })),
          }));
          update(
            { calendar: { ...fixture, stages } },
            { action: "scheduling.encounter_edited", reason: body.reason },
          );
        },
        withdraw: async (_id, { teamId, reason }) => {
          const name = swissFixture.teams.find((t) => t.teamId === teamId)?.name;
          update(
            {
              swiss: {
                ...fixture,
                withdrawnTeamIds: [...(fixture.withdrawnTeamIds ?? []), teamId],
              },
            },
            { action: "scheduling.team_withdrawn", reason: "Retiro de " + name + " · " + reason },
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
          update(
            { swiss: { ...fixture, stages } },
            {
              action: "scheduling.round_closed",
              reason: "Ronda " + number + " cerrada · " + reason,
            },
          );
        },
      }}
    />
  );
}
