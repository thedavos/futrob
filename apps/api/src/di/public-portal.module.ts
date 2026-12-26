import {
  GetPublicBracketUseCase,
  GetPublicCalendarUseCase,
  GetPublicCompetitionUseCase,
  GetPublicCoverUseCase,
  GetPublicOrganizationUseCase,
  GetPublicRankingsUseCase,
  GetPublicFixtureUseCase,
  GetPublicResultUseCase,
  GetPublicRulesUseCase,
  GetPublicStandingsUseCase,
  GetPublicTeamUseCase,
  GetPublicTeamsUseCase,
  ListPublicCompetitionsUseCase,
  ResolvePublicMediaUseCase,
} from "@futrob/public-portal";
import type {
  CompetitionDiscoveryReader,
  CompetitionEntryRepository,
  CompetitionRepository,
} from "@futrob/competitions";
import type { OrganizationRepository } from "@futrob/organizations";
import type { OfficialResultReaderPort } from "@futrob/results";
import type { CompetitionFixtureSourcePort, FixturePlanRepository } from "@futrob/scheduling";
import type { ClockPort } from "@futrob/shared-kernel";
import type {
  CompetitionStandingSnapshotRepository,
  RankingSnapshotRepository,
} from "@futrob/statistics";
import type {
  CompetitionRosterMembershipRepository,
  ExternalClubConnectionRepository,
  PlayerGameAccountRepository,
  TeamRepository,
} from "@futrob/teams";
import {
  CompetitionsPublicRulesReader,
  DiscoveryPublishedCompetitionDirectory,
  OrganizationScopedPublishedCompetitionReader,
  SchedulingPublicBracketReader,
  SchedulingPublicCalendarReader,
  StatisticsPublicRankingsReader,
  StatisticsPublicStandingsReader,
} from "@/adapters/public-portal/readers.ts";
import {
  OrganizationsPublicOrganizationReader,
  RosterPublicPlayerDirectory,
  TeamsPublicTeamDirectory,
} from "@/adapters/public-portal/directories.ts";
import {
  singleFlightFixturePlans,
  singleFlightPublicReaders,
  type PublicCompetitionReaders,
} from "@/adapters/public-portal/single-flight-readers.ts";
import { FixtureStandingContextReader } from "@/adapters/statistics/fixture-standing-context-reader.ts";

import { readVerifiedCrest } from "@/adapters/game-data/ea-clubs/verified-crest.ts";
import { ResultGraphics } from "@/adapters/public-portal/graphics/result-graphics.ts";

export function createPublicPortalModule(input: {
  readonly fetcher: typeof fetch;
  readonly clock: ClockPort;
  readonly organizations: Pick<OrganizationRepository, "getBySlug" | "getById" | "getByIds">;
  readonly discovery: CompetitionDiscoveryReader;
  readonly competitions: Pick<CompetitionRepository, "findById" | "listByOrganization">;
  readonly entries: Pick<
    CompetitionEntryRepository,
    "listApprovedTeamIdsByCompetition" | "listByCompetition"
  >;
  readonly standings: CompetitionStandingSnapshotRepository;
  readonly fixtureSource: CompetitionFixtureSourcePort;
  readonly rankings: Pick<RankingSnapshotRepository, "findByCompetitionAndKind">;
  readonly fixturePlans: Pick<FixturePlanRepository, "listActive" | "listActiveTeamIds">;
  readonly officialResults: Pick<OfficialResultReaderPort, "listScoresByCompetition">;
  readonly teams: Pick<TeamRepository, "findByIds">;
  readonly rosters: Pick<
    CompetitionRosterMembershipRepository,
    "listByCompetitionAndPlayers" | "listByTeam"
  >;
  readonly accounts: Pick<PlayerGameAccountRepository, "findByIds">;
  readonly connections: Pick<ExternalClubConnectionRepository, "findByTeam" | "findByTeams">;
}) {
  const competitions = new OrganizationScopedPublishedCompetitionReader(
    input.organizations,
    input.discovery,
  );
  const organizations = new OrganizationsPublicOrganizationReader(
    input.organizations,
    input.competitions,
  );
  const readersFrom = (
    fixturePlans: Pick<FixturePlanRepository, "listActive">,
  ): PublicCompetitionReaders => ({
    standings: new StatisticsPublicStandingsReader({
      standings: input.standings,
      standingContext: new FixtureStandingContextReader({
        fixturePlans,
        results: input.officialResults,
        source: input.fixtureSource,
      }),
      clock: input.clock,
    }),
    calendar: new SchedulingPublicCalendarReader(fixturePlans, input.officialResults),
    bracket: new SchedulingPublicBracketReader(fixturePlans, input.officialResults),
    rankings: new StatisticsPublicRankingsReader(input.rankings),
    rules: new CompetitionsPublicRulesReader(input.competitions),
    teams: new TeamsPublicTeamDirectory({
      teams: input.teams,
      entries: input.entries,
      fixturePlans: input.fixturePlans,
      connections: input.connections,
    }),
    players: new RosterPublicPlayerDirectory(input.rosters, input.accounts),
  });
  const { standings, calendar, bracket, rankings, rules, teams, players } =
    singleFlightPublicReaders(readersFrom(singleFlightFixturePlans(input.fixturePlans)));
  const unshared = { competitions, clock: input.clock, ...readersFrom(input.fixturePlans) };
  return {
    graphics: new ResultGraphics(
      {
        async render(model) {
          const { renderResultGraphic } =
            await import("@/adapters/public-portal/graphics/node-result-graphic.ts");
          return renderResultGraphic(model, (url) => readVerifiedCrest(input.fetcher, url));
        },
      },
      input.clock,
    ),
    /**
     * For checking that a graphic version is still current. Joining a load that started before
     * the change would accept the outdated version, so these reads never share one.
     */
    versionReads: {
      getCompetition: new GetPublicCompetitionUseCase(unshared),
      getStandings: new GetPublicStandingsUseCase(unshared),
      getCalendar: new GetPublicCalendarUseCase(unshared),
      getFixture: new GetPublicFixtureUseCase(unshared),
      getResult: new GetPublicResultUseCase(unshared),
    },
    listCompetitions: new ListPublicCompetitionsUseCase(
      new DiscoveryPublishedCompetitionDirectory(input.discovery, input.organizations),
    ),
    getCompetition: new GetPublicCompetitionUseCase({
      competitions,
      calendar,
      standings,
      bracket,
      teams,
      clock: input.clock,
    }),
    getCover: new GetPublicCoverUseCase({
      competitions,
      standings,
      calendar,
      bracket,
      rankings,
      players,
      teams,
      clock: input.clock,
    }),
    getStandings: new GetPublicStandingsUseCase({ competitions, standings, teams }),
    getCalendar: new GetPublicCalendarUseCase({
      competitions,
      calendar,
      teams,
      clock: input.clock,
    }),
    getFixture: new GetPublicFixtureUseCase({ competitions, calendar, teams, clock: input.clock }),
    getResult: new GetPublicResultUseCase({ competitions, calendar, teams }),
    getTeams: new GetPublicTeamsUseCase({ competitions, teams }),
    getTeam: new GetPublicTeamUseCase({
      competitions,
      teams,
      calendar,
      standings,
      players,
      clock: input.clock,
    }),
    getOrganization: new GetPublicOrganizationUseCase(organizations),
    resolveMedia: new ResolvePublicMediaUseCase({ competitions, organizations }),
    getRules: new GetPublicRulesUseCase({
      competitions,
      rules,
    }),
    getBracket: new GetPublicBracketUseCase({
      competitions,
      bracket,
      teams,
      clock: input.clock,
    }),
    getRankings: new GetPublicRankingsUseCase({
      competitions,
      rankings,
      players,
      teams,
    }),
  };
}

export type PublicPortalModule = ReturnType<typeof createPublicPortalModule>;
