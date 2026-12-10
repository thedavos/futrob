import {
  GetPublicBracketUseCase,
  GetPublicCalendarUseCase,
  GetPublicCompetitionUseCase,
  GetPublicCoverUseCase,
  GetPublicOrganizationUseCase,
  GetPublicRankingsUseCase,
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
import type { FixturePlanRepository } from "@futrob/scheduling";
import type { ClockPort } from "@futrob/shared-kernel";
import type {
  CompetitionStandingSnapshotRepository,
  CompetitionSwissStandingReaderPort,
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
import { FixtureStandingStructureReader } from "@/adapters/statistics/fixture-standing-structure-reader.ts";

export function createPublicPortalModule(input: {
  readonly clock: ClockPort;
  readonly organizations: Pick<OrganizationRepository, "getBySlug" | "getById" | "getByIds">;
  readonly discovery: CompetitionDiscoveryReader;
  readonly competitions: Pick<CompetitionRepository, "findById" | "listByOrganization">;
  readonly entries: Pick<
    CompetitionEntryRepository,
    "listApprovedTeamIdsByCompetition" | "listByCompetition"
  >;
  readonly standings: CompetitionStandingSnapshotRepository;
  readonly swissStandings: CompetitionSwissStandingReaderPort;
  readonly rankings: Pick<RankingSnapshotRepository, "findByCompetitionAndKind">;
  readonly fixturePlans: Pick<FixturePlanRepository, "listActive" | "listActiveTeamIds">;
  readonly officialResults: Pick<OfficialResultReaderPort, "listScoresByCompetition">;
  readonly teams: Pick<TeamRepository, "findByIds">;
  readonly rosters: Pick<
    CompetitionRosterMembershipRepository,
    "listByCompetitionAndPlayers" | "listByTeam"
  >;
  readonly accounts: Pick<PlayerGameAccountRepository, "findByIds">;
  readonly connections: Pick<ExternalClubConnectionRepository, "findByTeam">;
}) {
  const competitions = new OrganizationScopedPublishedCompetitionReader(
    input.organizations,
    input.discovery,
  );
  const teams = new TeamsPublicTeamDirectory({
    teams: input.teams,
    entries: input.entries,
    fixturePlans: input.fixturePlans,
    connections: input.connections,
  });
  const organizations = new OrganizationsPublicOrganizationReader(
    input.organizations,
    input.competitions,
  );
  const standings = new StatisticsPublicStandingsReader({
    standings: input.standings,
    structure: new FixtureStandingStructureReader({ fixturePlans: input.fixturePlans }),
    swissStandings: input.swissStandings,
    clock: input.clock,
  });
  const calendar = new SchedulingPublicCalendarReader(input.fixturePlans, input.officialResults);
  const bracket = new SchedulingPublicBracketReader(input.fixturePlans, input.officialResults);
  const rankings = new StatisticsPublicRankingsReader(input.rankings);
  const players = new RosterPublicPlayerDirectory(input.rosters, input.accounts);
  return {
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
      rules: new CompetitionsPublicRulesReader(input.competitions),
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
