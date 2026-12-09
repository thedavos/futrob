import type { Pool } from "pg";
import {
  GetTeamPerformanceRankingUseCase,
  RebuildTeamPerformanceRankingUseCase,
  type TeamPerformanceRankingLockPort,
  GetCompetitionRankingsUseCase,
  GetCompetitionStandingsUseCase,
  GetCompetitionTeamStatisticsUseCase,
  GetMyPersonalStatisticsUseCase,
  ListMyMatchContributionsUseCase,
  ProjectOfficialResultUseCase,
  RebuildCompetitionRankingsUseCase,
  RebuildCompetitionStatisticsUseCase,
  RefreshCompetitionStandingsUseCase,
  type CompetitionStandingSnapshotRepository,
  type PlayerIdentityResolverPort,
  type PlayerProfileLookupPort,
  type PerformanceRankingAccessPort,
  type CompetitionStandingStructureReaderPort,
  type CompetitionSwissStandingReaderPort,
  type RankingSnapshotRepository,
  type CompetitionPointDeductionReaderPort,
  type EncounterStageReaderPort,
} from "@futrob/statistics";
import type { CompetitionEntryRepository, CompetitionRepository } from "@futrob/competitions";
import type { EncounterReaderPort, OfficialResultReaderPort } from "@futrob/results";
import type { CompetitionFixtureSourcePort, FixturePlanRepository } from "@futrob/scheduling";
import type {
  CompetitionRosterBatchReader,
  CompetitionRosterMembershipRepository,
  PlayerGameAccountBatchReader,
  PlayerGameAccountRepository,
  PlayerProfileRepository,
} from "@futrob/teams";
import type { AuthorizationPort, EventPublisherPort, TransactionPort } from "@futrob/shared-kernel";
import { SystemClock } from "@/adapters/organizations/crypto-ports";
import { CompetitionsMatchRulesReader } from "@/adapters/statistics/competition-match-rules-reader";
import { CompetitionsRankingEligibilityReader } from "@/adapters/statistics/competition-ranking-eligibility-reader";
import { FixtureStandingStructureReader } from "@/adapters/statistics/fixture-standing-structure-reader";
import { FixtureSwissStandingReader } from "@/adapters/statistics/fixture-swiss-standing-reader";
import { TeamsPlayerIdentityResolver } from "@/adapters/statistics/player-identity-resolver";
import { TeamsPlayerProfileLookup } from "@/adapters/statistics/player-profile-lookup";
import {
  InMemoryCompetitionStandingSnapshotRepository,
  InMemoryPlayerCompetitionStatsRepository,
  InMemoryPlayerMatchContributionRepository,
  InMemoryPlayerPersonalStatsRepository,
  InMemoryRankingSnapshotRepository,
  InMemoryTeamCompetitionStatsRepository,
  InMemoryTeamMatchContributionRepository,
} from "@/adapters/statistics/in-memory.repositories";
import {
  PostgresPlayerCompetitionStatsRepository,
  PostgresPlayerMatchContributionRepository,
  PostgresPlayerPersonalStatsRepository,
} from "@/adapters/statistics/player-postgres.repositories";
import {
  PostgresCompetitionStandingSnapshotRepository,
  PostgresRankingSnapshotRepository,
  PostgresTeamCompetitionStatsRepository,
  PostgresTeamMatchContributionRepository,
} from "@/adapters/statistics/team-postgres.repositories";

import { OfficialTeamPerformanceSource } from "@/adapters/statistics/team-performance-source.ts";
import {
  InMemoryTeamPerformanceRankingLock,
  PostgresTeamPerformanceRankingLock,
} from "@/adapters/statistics/team-performance-lock.ts";
import {
  InMemoryTeamPerformanceRankingRepository,
  PostgresTeamPerformanceRankingRepository,
} from "@/adapters/statistics/team-performance-ranking.repositories.ts";

export type StatisticsModule = {
  useCases: {
    getTeamPerformanceRanking: GetTeamPerformanceRankingUseCase;
    rebuildTeamPerformanceRanking: RebuildTeamPerformanceRankingUseCase;
    projectOfficialResult: ProjectOfficialResultUseCase;
    rebuildCompetitionStatistics: RebuildCompetitionStatisticsUseCase;
    refreshCompetitionStandings: RefreshCompetitionStandingsUseCase;
    rebuildCompetitionRankings: RebuildCompetitionRankingsUseCase;
    getMyPersonalStatistics: GetMyPersonalStatisticsUseCase;
    listMyMatchContributions: ListMyMatchContributionsUseCase;
    getCompetitionStandings: GetCompetitionStandingsUseCase;
    getCompetitionTeamStatistics: GetCompetitionTeamStatisticsUseCase;
    getCompetitionRankings: GetCompetitionRankingsUseCase;
  };
  ports: {
    swissStandings: CompetitionSwissStandingReaderPort;
    standingStructure: CompetitionStandingStructureReaderPort;
    teamPerformanceLock: TeamPerformanceRankingLockPort;
    identities: PlayerIdentityResolverPort;
    profiles: PlayerProfileLookupPort;
    standings: CompetitionStandingSnapshotRepository;
    rankings: RankingSnapshotRepository;
  };
};

export function createStatisticsModule(deps: {
  pool: Pool | null;
  resultReader: OfficialResultReaderPort;
  accounts: PlayerGameAccountRepository & PlayerGameAccountBatchReader;
  rosters: CompetitionRosterMembershipRepository & CompetitionRosterBatchReader;
  profiles: PlayerProfileRepository;
  competitions: Pick<CompetitionRepository, "findRulesByCompetitionId" | "findById">;
  entries: CompetitionEntryRepository;
  fixturePlans: Pick<FixturePlanRepository, "listActive">;
  fixtureSource: CompetitionFixtureSourcePort;
  authorization: AuthorizationPort;
  performanceRankingAccess: PerformanceRankingAccessPort;
  encounterReader?: EncounterReaderPort;
  /** Stages of many Encounters in one read, for the points rules of each (#403). */
  encounterStages?: EncounterStageReaderPort;
  /** Active sanction deductions, applied by projection and rebuild alike (ADR-0028). */
  pointDeductions?: CompetitionPointDeductionReaderPort;
  transaction: TransactionPort;
  eventPublisher: EventPublisherPort;
}): StatisticsModule {
  const matchRules = new CompetitionsMatchRulesReader(deps.competitions);
  const contributions =
    deps.pool === null
      ? new InMemoryPlayerMatchContributionRepository()
      : new PostgresPlayerMatchContributionRepository(deps.pool);
  const competitionStats =
    deps.pool === null
      ? new InMemoryPlayerCompetitionStatsRepository()
      : new PostgresPlayerCompetitionStatsRepository(deps.pool);
  const personalStats =
    deps.pool === null
      ? new InMemoryPlayerPersonalStatsRepository()
      : new PostgresPlayerPersonalStatsRepository(deps.pool);
  const teamContributions =
    deps.pool === null
      ? new InMemoryTeamMatchContributionRepository()
      : new PostgresTeamMatchContributionRepository(deps.pool, {
          encounterReader: deps.encounterReader,
          encounterStages: deps.encounterStages,
          matchRules,
        });
  const teamCompetitionStats =
    deps.pool === null
      ? new InMemoryTeamCompetitionStatsRepository()
      : new PostgresTeamCompetitionStatsRepository(deps.pool);
  const standings =
    deps.pool === null
      ? new InMemoryCompetitionStandingSnapshotRepository()
      : new PostgresCompetitionStandingSnapshotRepository(deps.pool);
  const rankings =
    deps.pool === null
      ? new InMemoryRankingSnapshotRepository()
      : new PostgresRankingSnapshotRepository(deps.pool);
  const identities = new TeamsPlayerIdentityResolver(deps.rosters, deps.accounts);
  const profiles = new TeamsPlayerProfileLookup(deps.profiles);
  const clock = new SystemClock();
  const standingStructure = new FixtureStandingStructureReader({
    fixturePlans: deps.fixturePlans,
  });
  const rebuildRankings = new RebuildCompetitionRankingsUseCase({
    contributions,
    teamContributions,
    rankings,
    eligibility: new CompetitionsRankingEligibilityReader(deps.competitions),
    eventPublisher: deps.eventPublisher,
    transaction: deps.transaction,
    clock,
  });
  const teamPerformanceLock =
    deps.pool === null
      ? new InMemoryTeamPerformanceRankingLock()
      : new PostgresTeamPerformanceRankingLock(deps.pool);
  const teamPerformanceRankings =
    deps.pool === null
      ? new InMemoryTeamPerformanceRankingRepository()
      : new PostgresTeamPerformanceRankingRepository(deps.pool);
  const teamPerformanceSources = new OfficialTeamPerformanceSource({
    competitions: deps.competitions,
    entries: deps.entries,
    results: deps.resultReader,
    contributions: teamContributions,
  });
  const rebuildTeamPerformance = new RebuildTeamPerformanceRankingUseCase({
    sources: teamPerformanceSources,
    rankings: teamPerformanceRankings,
    lock: teamPerformanceLock,
    transaction: deps.transaction,
    clock,
  });
  const projectOfficialResult = new ProjectOfficialResultUseCase({
    officialResults: deps.resultReader,
    encounterReader: deps.encounterReader,
    encounterStages: deps.encounterStages,
    identities,
    contributions,
    competitionStats,
    personalStats,
    teamContributions,
    teamCompetitionStats,
    standings,
    matchRules,
    pointDeductions: deps.pointDeductions,
    standingStructure,
    rebuildRankings,
    teamPerformanceLock,
    rebuildTeamPerformance,
    transaction: deps.transaction,
    clock,
  });

  const swissStandings = new FixtureSwissStandingReader({
    fixturePlans: deps.fixturePlans,
    results: deps.resultReader,
    source: deps.fixtureSource,
  });
  return {
    useCases: {
      getTeamPerformanceRanking: new GetTeamPerformanceRankingUseCase({
        rankings: teamPerformanceRankings,
        authorization: deps.authorization,
        planAccess: deps.performanceRankingAccess,
      }),
      rebuildTeamPerformanceRanking: rebuildTeamPerformance,
      projectOfficialResult,
      rebuildCompetitionStatistics: new RebuildCompetitionStatisticsUseCase({
        officialResults: deps.resultReader,
        identities,
        contributions,
        competitionStats,
        personalStats,
        teamContributions,
        teamCompetitionStats,
        standings,
        matchRules,
        pointDeductions: deps.pointDeductions,
        standingStructure,
        rebuildRankings,
        teamPerformanceLock,
        teamPerformanceSources,
        rebuildTeamPerformance,
        encounterReader: deps.encounterReader,
        encounterStages: deps.encounterStages,
        eventPublisher: deps.eventPublisher,
        transaction: deps.transaction,
        clock,
      }),
      refreshCompetitionStandings: new RefreshCompetitionStandingsUseCase({
        officialResults: deps.resultReader,
        teamContributions,
        standings,
        matchRules,
        pointDeductions: deps.pointDeductions,
        standingStructure,
        encounterReader: deps.encounterReader,
        encounterStages: deps.encounterStages,
        teamPerformanceLock,
        transaction: deps.transaction,
        clock,
      }),
      rebuildCompetitionRankings: rebuildRankings,
      getMyPersonalStatistics: new GetMyPersonalStatisticsUseCase({
        personalStats,
        competitionStats,
        contributions,
        profiles,
        authorization: deps.authorization,
        clock,
      }),
      listMyMatchContributions: new ListMyMatchContributionsUseCase({
        contributions,
        profiles,
        authorization: deps.authorization,
      }),
      getCompetitionStandings: new GetCompetitionStandingsUseCase({
        standings,
        structure: standingStructure,
        swissStandings,
        authorization: deps.authorization,
        clock,
      }),
      getCompetitionTeamStatistics: new GetCompetitionTeamStatisticsUseCase({
        teamCompetitionStats,
        authorization: deps.authorization,
      }),
      getCompetitionRankings: new GetCompetitionRankingsUseCase({
        rankings,
        authorization: deps.authorization,
      }),
    },
    ports: {
      swissStandings,
      standingStructure,
      teamPerformanceLock,
      identities,
      profiles,
      standings,
      rankings,
    },
  };
}
