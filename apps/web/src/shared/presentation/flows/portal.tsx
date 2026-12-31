import { useLocation } from "@tanstack/react-router";
import { slugifyOrganizationText } from "@futrob/organizations";
import { regularRules } from "@/modules/competitions/presentation/competition-rules-fixtures.ts";
import { competitionsStoryRequests } from "@/modules/competitions/presentation/competitions-story-client.ts";
import type {
  GetPublicBracketResponse,
  GetPublicResultResponse,
  PublicStageRulesDto,
  CompetitionMatchRulesDto,
  PublicCalendarEntryDto,
  PublicCompetitionDto,
} from "@futrob/api-contracts";
import {
  portalRefFixture,
  publicCompetitionFixture,
  publicOrganizationFixture,
  publicResultFixture,
  publicStandingsFixture,
  publicTeamFixture,
  publicRankingFixture,
} from "@/modules/public-portal/presentation/public-portal.fixtures.ts";
import { PortalCalendarView } from "@/modules/public-portal/presentation/public-portal-calendar.tsx";
import { PortalCoverView } from "@/modules/public-portal/presentation/public-portal-cover.tsx";
import { PublicPortalLayout } from "@/modules/public-portal/presentation/public-portal-layout.tsx";
import {
  PORTAL_SECTIONS,
  portalRankingSearchSchema,
  portalCalendarProgress,
} from "@/modules/public-portal/presentation/public-portal-model.ts";
import {
  PortalBracketView,
  PortalRulesView,
  PortalTeamsView,
} from "@/modules/public-portal/presentation/public-portal-structure.tsx";
import {
  PortalRankingView,
  PortalStandingsView,
} from "@/modules/public-portal/presentation/public-portal-tables.tsx";
import { PortalOrganizationView } from "@/modules/public-portal/presentation/public-portal-organization.tsx";
import { PortalTeamView } from "@/modules/public-portal/presentation/public-portal-team.tsx";
import { PortalResultView } from "@/modules/public-portal/presentation/public-portal-result.tsx";
import { PortalNotFound } from "@/modules/public-portal/presentation/public-portal-states.tsx";

import { portal, useFlow, type League } from "./session.tsx";

function publicStage(
  stage: PublicStageRulesDto["stage"],
  rules: CompetitionMatchRulesDto,
): PublicStageRulesDto {
  const { winPoints, drawPoints, lossPoints, officialMatchesPerEncounter, resolutionMode } = rules;
  return {
    stage,
    winPoints,
    drawPoints,
    lossPoints,
    officialMatchesPerEncounter,
    resolutionMode,
    rescheduling: rules.allowRescheduling
      ? {
          allowed: true,
          maxPerTeam: rules.maxReschedulesPerTeam,
          minimumNoticeHours: rules.minimumRescheduleNoticeHours,
        }
      : { allowed: false },
  };
}

function projections(l: League) {
  const rules = l.rules?.regularStage ?? l.rules?.knockoutStage ?? regularRules;
  const stages = [];
  if (l.format !== "knockout") stages.push(publicStage("regular", rules));
  if (l.rules?.knockoutStage || (!l.rules && l.format === "league-playoffs"))
    stages.push(publicStage("knockout", l.rules?.knockoutStage ?? regularRules));
  const official = l.decision === "official";
  const scores = official ? l.proposal : [];
  const goals = scores.reduce((sum, s) => [sum[0] + s.homeGoals, sum[1] + s.awayGoals], [0, 0]);
  const games =
    rules.resolutionMode === "independent_matches"
      ? scores.map(({ homeGoals, awayGoals }) => [homeGoals, awayGoals])
      : official
        ? [goals]
        : [];
  const teams = [
    { name: l.home, ref: "Ab3pQ9wX1aB2" },
    { name: l.away, ref: publicTeamFixture.ref },
  ];
  const rows = teams
    .map(({ name, ref: teamRef }, i) => {
      const goalsFor = goals[i],
        goalsAgainst = goals[1 - i];
      const wins = games.filter((game) => game[i] > game[1 - i]).length;
      const draws = games.filter((game) => game[i] === game[1 - i]).length;
      const losses = games.length - wins - draws;
      const pointsDeducted = i
        ? 0
        : l.sanctions.reduce(
            (total, row) => total + (row.revocation ? 0 : (row.pointsDeducted ?? 0)),
            0,
          );
      return {
        teamRef,
        teamName: name,
        played: games.length,
        wins,
        draws,
        losses,
        goalsFor,
        goalsAgainst,
        goalDifference: goalsFor - goalsAgainst,
        points:
          rules.winPoints * wins +
          rules.drawPoints * draws +
          rules.lossPoints * losses -
          pointsDeducted,
        pointsDeducted,
        form: [],
      };
    })
    .sort((a, b) => b.points - a.points || b.goalDifference - a.goalDifference)
    .map((row, index) => ({ ...row, position: index + 1 }));
  const standings = { ...publicStandingsFixture, rows };
  const entries: PublicCalendarEntryDto[] = l.kickoff
    ? [
        {
          roundNumber: 1,
          scheduledStartAt: l.kickoff,
          homeTeamName: l.home,
          awayTeamName: l.away,
          status: official ? "official" : "scheduled",
          score: official ? scores : null,
          ...(official && { resultRef: publicResultFixture.ref }),
        },
      ]
    : [];
  const bracket: GetPublicBracketResponse["bracket"] =
    l.format === "knockout" && entries.length
      ? {
          timeZone: "America/Lima",
          stages: [
            {
              kind: "knockout",
              rounds: [
                {
                  number: 1,
                  scheduledStartAt: entries[0].scheduledStartAt,
                  encounters: [
                    {
                      order: 1,
                      scheduledStartAt: entries[0].scheduledStartAt,
                      officialMatchCount: rules.officialMatchesPerEncounter,
                      home: { kind: "team", name: l.home },
                      away: { kind: "team", name: l.away },
                      status: entries[0].status,
                      score: entries[0].score,
                      winner: goals[0] === goals[1] ? null : goals[0] > goals[1] ? "home" : "away",
                    },
                  ],
                },
              ],
            },
          ],
        }
      : null;
  const ranking = {
    ...publicRankingFixture,
    rows: publicRankingFixture.rows
      .map((row, i) => ({
        ...row,
        teamName: teams[i].name,
        value: goals[i],
        matchesPlayed: l.games,
      }))
      .filter((row) => row.value > 0)
      .sort((a, b) => b.value - a.value)
      .map((row, i) => ({ ...row, position: i + 1 })),
  };
  return { standings, teams, entries, ranking, stages, bracket };
}

export function Portal({ path }: { path: string }) {
  const { league: l } = useFlow();
  const search = portalRankingSearchSchema.parse(
    useLocation({ select: (location) => location.search }),
  );
  const ref = { ...portalRefFixture, organizationSlug: slugifyOrganizationText(l.organization) };
  const draft = competitionsStoryRequests().lastCreateInput;
  if (l.stage !== "published" && l.stage !== "paused" && l.stage !== "finished")
    return <PortalNotFound />;
  const competition: PublicCompetitionDto = {
    ...publicCompetitionFixture,
    platform: draft?.platform ?? publicCompetitionFixture.platform,
    gameEdition: draft?.gameEdition ?? publicCompetitionFixture.gameEdition,
    region: draft?.region ?? publicCompetitionFixture.region,
    timeZone: draft?.timeZone ?? publicCompetitionFixture.timeZone,
    startsOn: l.kickoff.split("T")[0] || null,
    endsOn: null,
    format: l.format,
    status: l.stage,
    name: l.name,
    approvedTeamCount: 2,
  };
  if (path === "/liga-norte")
    return (
      <PortalOrganizationView
        organization={{
          ...publicOrganizationFixture.organization,
          slug: ref.organizationSlug,
          name: l.organization,
        }}
        competitions={[
          {
            ...publicOrganizationFixture.competitions[0],
            startsOn: competition.startsOn,
            endsOn: null,
            name: l.name,
            status: l.stage,
            format: l.format,
          },
        ]}
      />
    );
  const { standings, teams, entries, ranking, stages, bracket } = projections(l);
  const calendar = { timeZone: competition.timeZone, entries };
  const official = l.decision === "official";
  const result: GetPublicResultResponse["result"] = {
    ...publicResultFixture,
    stageKind:
      l.format === "groups-knockout"
        ? "groups"
        : l.format === "league-playoffs"
          ? "league"
          : l.format,
    competitionName: l.name,
    home: { name: l.home, crestUrl: null },
    away: { name: l.away, crestUrl: null },
    score: l.proposal,
    roundNumber: 1,
  };
  const sharing = {
    portalRef: ref,
    readResult: async () => ({ status: "ready" as const, data: { result } }),
  };
  if (path.includes("/results/"))
    return official ? <PortalResultView result={result} {...sharing} /> : <PortalNotFound />;
  const section = PORTAL_SECTIONS.find((s) => path.startsWith(portal + "/" + s)) ?? "cover";
  const team = teams.find((item) => path.endsWith("/" + item.ref));
  function content() {
    if (team)
      return (
        <PortalTeamView
          portalRef={ref}
          timeZone={competition.timeZone}
          team={{
            ...publicTeamFixture,
            ...team,
            crestUrl: null,
            results: official ? entries : [],
            roster:
              team.name === l.home
                ? [{ playerName: "Nico_10" }, { playerName: l.player }]
                : publicTeamFixture.roster,
            standings: [],
          }}
        />
      );
    switch (section) {
      case "cover":
        return (
          <PortalCoverView
            calendar={calendar}
            competition={competition}
            leaders={[]}
            portalRef={ref}
            standings={standings}
          />
        );
      case "calendar":
        return (
          <PortalCalendarView
            calendar={calendar}
            portalRef={ref}
            team={search.team}
            sharing={sharing}
          />
        );
      case "standings":
        return <PortalStandingsView standings={standings} portalRef={ref} />;
      case "rankings":
        return (
          <PortalRankingView
            portalRef={ref}
            team={search.team}
            ranking={{
              ...ranking,
              kind: search.kind ?? "scorer",
              rows:
                l.source === "manual" || (search.kind && search.kind !== "scorer")
                  ? []
                  : ranking.rows,
            }}
          />
        );
      case "rules":
        return (
          <PortalRulesView
            portalRef={ref}
            rules={{
              stages,
              maxRosterSize: l.rules?.maxRosterSize ?? null,
              format: l.format,
              teams: { min: 2, max: 2 },
            }}
          />
        );
      case "teams":
        return <PortalTeamsView portalRef={ref} standings={standings} teams={teams} />;
      case "bracket":
        return <PortalBracketView portalRef={ref} bracket={bracket} format={l.format} />;
    }
  }
  return (
    <PublicPortalLayout
      competition={competition}
      championName={null}
      portalRef={ref}
      progress={portalCalendarProgress(entries, l.stage)}
      section={section}
    >
      {content()}
    </PublicPortalLayout>
  );
}
