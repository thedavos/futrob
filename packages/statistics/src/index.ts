export type {
  PlayerContributionSource,
  PlayerCorrelationStatus,
  PlayerMatchContribution,
} from "./domain/entities/player-match-contribution.ts";
export {
  officialSlotKey,
  type StandingResolutionMode,
  type TeamCorrelationStatus,
  type TeamMatchContribution,
  type TeamMatchSide,
} from "./domain/entities/team-match-contribution.ts";
export {
  PLAYER_STATISTIC_METRICS,
  createEmptyPartialFlags,
  type PlayerAggregateStats,
  type PlayerStatisticMetric,
  type PlayerStatisticPartialFlags,
  type PlayerStatisticRates,
  type PlayerStatisticTotals,
} from "./domain/entities/player-aggregate-stats.ts";
export type { PlayerCompetitionStats } from "./domain/entities/player-competition-stats.ts";
export type { PlayerPersonalStats } from "./domain/entities/player-personal-stats.ts";
export type { TeamAggregateStats } from "./domain/entities/team-aggregate-stats.ts";
export type { TeamCompetitionStats } from "./domain/entities/team-competition-stats.ts";
export {
  COMPETITION_STANDING_FORMULA_VERSION,
  COMPETITION_STANDING_SWISS_FORMULA_VERSION,
  LEGACY_COMPETITION_STANDING_FORMULA_VERSION,
  STANDING_FORM_LENGTH,
  competitionWideStandingTable,
  type CompetitionStandingFormulaVersion,
  type CompetitionStandingRow,
  type CompetitionStandingStageKind,
  type CompetitionStandingTable,
  type StandingFormResult,
  type CompetitionStandingSnapshot,
} from "./domain/entities/competition-standing-snapshot.ts";
export {
  DEFAULT_RANKING_ELIGIBILITY,
  RANKING_FORMULA_VERSION,
  RANKING_KINDS,
  type RankingEligibilityConfig,
  type RankingKind,
  type RankingRow,
  type RankingSnapshot,
} from "./domain/entities/ranking-snapshot.ts";
export {
  TEAM_PERFORMANCE_FORMULA_VERSION,
  TEAM_PERFORMANCE_WEIGHTS,
  scoreTeamPerformance,
  type TeamPerformanceMetric,
  type TeamPerformanceMetrics,
  type TeamPerformanceScore,
} from "./domain/policies/team-performance-v1.ts";
export type {
  MatchedPlayerContributionPageQuery,
  MatchedPlayerContributionQuery,
  PlayerMatchContributionRepository,
} from "./domain/ports/player-match-contribution.repository.ts";
export type { PlayerCompetitionStatsRepository } from "./domain/ports/player-competition-stats.repository.ts";
export type { PlayerPersonalStatsRepository } from "./domain/ports/player-personal-stats.repository.ts";
export type { TeamMatchContributionRepository } from "./domain/ports/team-match-contribution.repository.ts";
export type { TeamCompetitionStatsRepository } from "./domain/ports/team-competition-stats.repository.ts";
export type { CompetitionStandingSnapshotRepository } from "./domain/ports/competition-standing-snapshot.repository.ts";
export type { RankingSnapshotRepository } from "./domain/ports/ranking-snapshot.repository.ts";
export type {
  CompetitionMatchPointsRules,
  CompetitionMatchRulesQuery,
  CompetitionMatchRulesReaderPort,
} from "./domain/ports/competition-match-rules-reader.port.ts";
export type {
  CompetitionPointDeduction,
  CompetitionPointDeductionReaderPort,
} from "./domain/ports/competition-point-deduction-reader.port.ts";
export type {
  CompetitionStandingStructure,
  CompetitionStandingStructureReaderPort,
  CompetitionStandingTableStructure,
} from "./domain/ports/competition-standing-structure-reader.port.ts";
export type {
  CompetitionStandingContext,
  CompetitionStandingContextReaderPort,
  CompetitionSwissProgress,
  CompetitionSwissStandingContext,
} from "./domain/ports/competition-standing-context-reader.port.ts";
export { applySwissStandings } from "./domain/policies/apply-swiss-standings.ts";
export {
  composeCompetitionStandings,
  type CompetitionStandings,
  type CompetitionStandingsTable,
} from "./domain/policies/compose-competition-standings.ts";
export type { CompetitionRankingEligibilityReaderPort } from "./domain/ports/competition-ranking-eligibility-reader.port.ts";
export type { PlayerProfileLookupPort } from "./domain/ports/player-profile-lookup.port.ts";
export type { EncounterStageReaderPort } from "./domain/ports/encounter-stage-reader.port.ts";
export type {
  PlayerIdentityQuery,
  PlayerIdentityResolution,
  PlayerIdentityResolverPort,
} from "./domain/ports/player-identity-resolver.port.ts";
export {
  OfficialResultNotFound,
  type ProjectOfficialResultError,
} from "./domain/errors/project-official-result.errors.ts";
export { StatisticsAuthorizationForbidden } from "./domain/errors/statistics.errors.ts";
export {
  STATISTICS_PERMISSION,
  STATISTICS_PERMISSIONS,
} from "./domain/policies/statistics-permissions.ts";
export { buildCompetitionStandings } from "./domain/policies/build-competition-standings.ts";
export {
  ProjectOfficialResultUseCase,
  type ProjectOfficialResultDependencies,
  type ProjectOfficialResultInput,
  type ProjectOfficialResultOutput,
} from "./application/project-official-result/project-official-result.use-case.ts";
export {
  RebuildCompetitionStatisticsUseCase,
  type RebuildCompetitionStatisticsDependencies,
  type RebuildCompetitionStatisticsInput,
  type RebuildCompetitionStatisticsOutput,
} from "./application/rebuild-competition-statistics/rebuild-competition-statistics.use-case.ts";
export {
  RefreshCompetitionStandingsUseCase,
  type RefreshCompetitionStandingsDependencies,
  type RefreshCompetitionStandingsInput,
  type RefreshCompetitionStandingsOutput,
} from "./application/refresh-competition-standings/refresh-competition-standings.use-case.ts";
export {
  RebuildCompetitionRankingsUseCase,
  type RebuildCompetitionRankingsDependencies,
  type RebuildCompetitionRankingsInput,
  type RebuildCompetitionRankingsOutput,
} from "./application/rebuild-competition-rankings/rebuild-competition-rankings.use-case.ts";
export type { CompetitionStatisticsRebuiltEvent } from "./domain/events/competition-statistics-rebuilt.event.ts";
export type { RankingsUpdatedEvent } from "./domain/events/rankings-updated.event.ts";
export {
  GetMyPersonalStatisticsUseCase,
  type GetMyPersonalStatisticsDependencies,
  type GetMyPersonalStatisticsInput,
} from "./application/get-my-personal-statistics/get-my-personal-statistics.use-case.ts";
export {
  ListMyMatchContributionsUseCase,
  type ListMyMatchContributionsDependencies,
  type ListMyMatchContributionsInput,
  type ListMyMatchContributionsOutput,
} from "./application/list-my-match-contributions/list-my-match-contributions.use-case.ts";
export {
  GetCompetitionStandingsUseCase,
  type GetCompetitionStandingsDependencies,
  type GetCompetitionStandingsInput,
} from "./application/get-competition-standings/get-competition-standings.use-case.ts";
export {
  GetCompetitionTeamStatisticsUseCase,
  type GetCompetitionTeamStatisticsDependencies,
  type GetCompetitionTeamStatisticsInput,
} from "./application/get-competition-team-statistics/get-competition-team-statistics.use-case.ts";
export {
  GetCompetitionRankingsUseCase,
  type GetCompetitionRankingsDependencies,
  type GetCompetitionRankingsInput,
} from "./application/get-competition-rankings/get-competition-rankings.use-case.ts";
export type { OfficialResultReaderPort } from "@futrob/results";
export * from "./domain/entities/team-performance-ranking-snapshot.ts";
export * from "./domain/ports/team-performance-ranking.repository.ts";
export type { PerformanceRankingAccessPort } from "./domain/ports/performance-ranking-access.port.ts";
export * from "./domain/errors/team-performance.errors.ts";
export { buildTeamPerformanceRanking } from "./domain/policies/build-team-performance-ranking.ts";
export {
  RebuildTeamPerformanceRankingUseCase,
  type RebuildTeamPerformanceRankingDependencies,
} from "./application/rebuild-team-performance-ranking/rebuild-team-performance-ranking.use-case.ts";
export { GetTeamPerformanceRankingUseCase } from "./application/get-team-performance-ranking/get-team-performance-ranking.use-case.ts";
