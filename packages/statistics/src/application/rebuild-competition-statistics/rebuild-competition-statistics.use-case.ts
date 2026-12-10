import type {
  EncounterReaderPort,
  OfficialResult,
  OfficialResultReaderPort,
} from "@futrob/results";
import {
  ok,
  type ClockPort,
  type CompetitionId,
  type OrganizationId,
  type EventPublisherPort,
  type Result,
  type TeamId,
  type TransactionPort,
} from "@futrob/shared-kernel";
import type { PlayerMatchContribution } from "../../domain/entities/player-match-contribution.ts";
import type {
  StandingResolutionMode,
  TeamMatchContribution,
} from "../../domain/entities/team-match-contribution.ts";
import type { ProjectOfficialResultError } from "../../domain/errors/project-official-result.errors.ts";
import type { CompetitionMatchRulesReaderPort } from "../../domain/ports/competition-match-rules-reader.port.ts";
import type { CompetitionPointDeductionReaderPort } from "../../domain/ports/competition-point-deduction-reader.port.ts";
import type { CompetitionStandingSnapshotRepository } from "../../domain/ports/competition-standing-snapshot.repository.ts";
import type { PlayerCompetitionStatsRepository } from "../../domain/ports/player-competition-stats.repository.ts";
import type { PlayerIdentityResolverPort } from "../../domain/ports/player-identity-resolver.port.ts";
import type { PlayerMatchContributionRepository } from "../../domain/ports/player-match-contribution.repository.ts";
import type { PlayerPersonalStatsRepository } from "../../domain/ports/player-personal-stats.repository.ts";
import type { TeamCompetitionStatsRepository } from "../../domain/ports/team-competition-stats.repository.ts";
import type { TeamMatchContributionRepository } from "../../domain/ports/team-match-contribution.repository.ts";
import type { CompetitionStandingStructureReaderPort } from "../../domain/ports/competition-standing-structure-reader.port.ts";
import type { EncounterStageReaderPort } from "../../domain/ports/encounter-stage-reader.port.ts";
import {
  saveCompetitionStandings,
  savePlayerAggregates,
  saveTeamAggregate,
} from "../save-competition-projections.ts";
import { projectOfficialResultContributions } from "../project-official-result/project-official-result-projection.ts";
import { officialSlotTimes } from "../official-slot-times.ts";
import { addMatchedPlayerProfiles, addMatchedTeams } from "../matched-contribution-ids.ts";
import type {
  TeamPerformanceRankingLockPort,
  TeamPerformanceSourcePort,
} from "../../domain/ports/team-performance-ranking.repository.ts";
import type { RebuildTeamPerformanceRankingUseCase } from "../rebuild-team-performance-ranking/rebuild-team-performance-ranking.use-case.ts";
import type { RebuildCompetitionRankingsUseCase } from "../rebuild-competition-rankings/rebuild-competition-rankings.use-case.ts";

export interface RebuildCompetitionStatisticsInput {
  readonly organizationId?: OrganizationId;
  readonly competitionId: CompetitionId;
}

export interface RebuildCompetitionStatisticsOutput {
  readonly competitionId: CompetitionId;
  readonly officialResultsProjected: number;
  readonly contributionsProjected: number;
}

export interface RebuildCompetitionStatisticsDependencies {
  readonly officialResults: OfficialResultReaderPort;
  readonly identities: PlayerIdentityResolverPort;
  readonly contributions: PlayerMatchContributionRepository;
  readonly competitionStats: PlayerCompetitionStatsRepository;
  readonly personalStats: PlayerPersonalStatsRepository;
  readonly teamContributions: TeamMatchContributionRepository;
  readonly teamCompetitionStats: TeamCompetitionStatsRepository;
  readonly standings: CompetitionStandingSnapshotRepository;
  readonly matchRules: CompetitionMatchRulesReaderPort;
  /** Active sanction deductions (ADR-0028); absent means none. */
  readonly pointDeductions?: CompetitionPointDeductionReaderPort;
  /** Tables of the current fixture (#359); absent keeps one competition-wide table. */
  readonly standingStructure?: CompetitionStandingStructureReaderPort;
  readonly encounterReader?: EncounterReaderPort;
  /** Stages of many Encounters in one read, for the points rules of each (#403). */
  readonly encounterStages?: EncounterStageReaderPort;
  readonly rebuildRankings: Pick<RebuildCompetitionRankingsUseCase, "execute">;
  readonly teamPerformanceLock?: TeamPerformanceRankingLockPort;
  readonly teamPerformanceSources?: TeamPerformanceSourcePort;
  readonly rebuildTeamPerformance?: Pick<RebuildTeamPerformanceRankingUseCase, "execute">;
  readonly eventPublisher: EventPublisherPort;
  readonly transaction: TransactionPort;
  readonly clock: ClockPort;
}

export class RebuildCompetitionStatisticsUseCase {
  constructor(private readonly deps: RebuildCompetitionStatisticsDependencies) {}

  execute(
    input: RebuildCompetitionStatisticsInput,
  ): Promise<Result<RebuildCompetitionStatisticsOutput, ProjectOfficialResultError>> {
    const lock = this.deps.teamPerformanceLock;
    if (!lock) return this.executeLocked(input);
    return this.deps.transaction.runInTransaction(() =>
      lock.runExclusive(input.competitionId, () => this.executeLocked(input)),
    );
  }

  private async executeLocked(
    input: RebuildCompetitionStatisticsInput,
  ): Promise<Result<RebuildCompetitionStatisticsOutput, ProjectOfficialResultError>> {
    if (input.organizationId && this.deps.teamPerformanceSources) {
      await this.deps.teamPerformanceSources.validateScope({
        organizationId: input.organizationId,
        competitionId: input.competitionId,
      });
    }
    const officialResults = await this.deps.officialResults.listByCompetition(
      input.competitionId,
      input.organizationId,
    );
    const latestResults = latestByEncounter(officialResults);
    const previousPlayers = await this.deps.contributions.listByCompetition(input.competitionId);
    const previousTeams = await this.deps.teamContributions.listByCompetition(
      input.competitionId,
      input.organizationId,
    );
    const affectedPlayerProfiles = matchedPlayerProfiles(previousPlayers);
    const affectedTeams = matchedTeams(previousTeams);

    const frozenByEncounter = frozenResolutionModeByEncounter(previousTeams);
    const rebuilt = await this.deps.transaction.runInTransaction(async () => {
      await this.deps.contributions.deleteByCompetition(input.competitionId);
      await this.deps.teamContributions.deleteByCompetition(input.competitionId);
      await this.deps.competitionStats.deleteByCompetition(input.competitionId);
      await this.deps.teamCompetitionStats.deleteByCompetition(input.competitionId);
      await this.deps.standings.deleteByCompetition(input.competitionId);
      let officialResultsProjected = 0;
      let contributionsProjected = 0;

      // Aggregates and standings are rebuilt once below from the full set, not per result.
      for (const officialResult of latestResults) {
        const projected = await projectOfficialResultContributions(
          this.deps,
          officialResult,
          frozenByEncounter.get(officialResult.encounterId),
        );
        await this.deps.contributions.saveMany(projected.players);
        await this.deps.teamContributions.saveMany(projected.teams);
        if (officialResult.status === "approved") officialResultsProjected += 1;
        contributionsProjected += projected.players.length;
      }

      const currentPlayers = await this.deps.contributions.listByCompetition(input.competitionId);
      const currentTeams = await this.deps.teamContributions.listByCompetition(input.competitionId);
      addMatchedPlayerProfiles(affectedPlayerProfiles, currentPlayers);
      addMatchedTeams(affectedTeams, currentTeams);
      await this.rebuildPlayerAggregates(
        input.competitionId,
        previousPlayers,
        currentPlayers,
        affectedPlayerProfiles,
      );
      await this.rebuildTeamAggregates(
        input.competitionId,
        previousTeams,
        currentTeams,
        affectedTeams,
      );
      await saveCompetitionStandings(this.deps, {
        competitionId: input.competitionId,
        organizationId:
          currentTeams[0]?.organizationId ??
          previousTeams[0]?.organizationId ??
          input.organizationId,
        contributions: currentTeams,
        occurredAtBySlot: officialSlotTimes(latestResults),
      });

      return ok({
        competitionId: input.competitionId,
        officialResultsProjected,
        contributionsProjected,
      });
    });

    if (!rebuilt.isOk()) return rebuilt;
    await this.deps.eventPublisher.publish({
      eventName: "statistics.competition-stats-rebuilt",
      occurredAt: this.deps.clock.now().toISOString(),
      payload: rebuilt.value,
    });
    await this.deps.rebuildRankings.execute({ competitionId: input.competitionId });
    const organizationId =
      input.organizationId ?? latestResults[0]?.organizationId ?? previousTeams[0]?.organizationId;
    if (organizationId && this.deps.rebuildTeamPerformance) {
      await this.deps.rebuildTeamPerformance.execute({
        organizationId,
        competitionId: input.competitionId,
      });
    }
    return rebuilt;
  }

  private async rebuildPlayerAggregates(
    competitionId: CompetitionId,
    previous: readonly PlayerMatchContribution[],
    current: readonly PlayerMatchContribution[],
    affectedPlayerProfiles: ReadonlySet<string>,
  ): Promise<void> {
    const organizationId = current[0]?.organizationId ?? previous[0]?.organizationId;
    if (!organizationId) return;

    const updatedAt = this.deps.clock.now();
    const personal = new Map<string, PlayerMatchContribution[]>();
    const players = [...affectedPlayerProfiles];
    for (const contribution of players.length === 0
      ? []
      : await this.deps.contributions.listByPlayerProfiles(players)) {
      if (contribution.correlationStatus !== "matched" || contribution.playerProfileId === null) {
        continue;
      }
      const list = personal.get(contribution.playerProfileId) ?? [];
      list.push(contribution);
      personal.set(contribution.playerProfileId, list);
    }
    await savePlayerAggregates(this.deps, {
      competitionId,
      organizationId,
      players: players.map((playerProfileId) => ({
        playerProfileId,
        competitionContributions: current.filter(
          (contribution) =>
            contribution.correlationStatus === "matched" &&
            contribution.playerProfileId === playerProfileId,
        ),
        personalContributions: personal.get(playerProfileId) ?? [],
      })),
      updatedAt,
    });
  }

  private async rebuildTeamAggregates(
    competitionId: CompetitionId,
    previous: readonly TeamMatchContribution[],
    current: readonly TeamMatchContribution[],
    affectedTeams: ReadonlySet<TeamId>,
  ): Promise<void> {
    const organizationId = current[0]?.organizationId ?? previous[0]?.organizationId;
    if (!organizationId) return;

    const updatedAt = this.deps.clock.now();
    for (const teamId of affectedTeams) {
      await saveTeamAggregate(this.deps, {
        teamId,
        competitionId,
        organizationId,
        contributions: current.filter(
          (contribution) =>
            contribution.correlationStatus === "matched" && contribution.teamId === teamId,
        ),
        updatedAt,
      });
    }
  }
}

function latestByEncounter(results: readonly OfficialResult[]): OfficialResult[] {
  const latest = new Map<string, OfficialResult>();
  for (const result of [...results].sort(
    (left, right) =>
      left.encounterId.localeCompare(right.encounterId) || left.revision - right.revision,
  )) {
    latest.set(result.encounterId, result);
  }
  return [...latest.values()];
}

function matchedPlayerProfiles(contributions: readonly PlayerMatchContribution[]): Set<string> {
  const profiles = new Set<string>();
  addMatchedPlayerProfiles(profiles, contributions);
  return profiles;
}

function matchedTeams(contributions: readonly TeamMatchContribution[]): Set<TeamId> {
  const teams = new Set<TeamId>();
  addMatchedTeams(teams, contributions);
  return teams;
}

function frozenResolutionModeByEncounter(
  contributions: readonly TeamMatchContribution[],
): ReadonlyMap<string, StandingResolutionMode> {
  const modes = new Map<string, StandingResolutionMode>();
  for (const contribution of contributions) {
    if (!modes.has(contribution.encounterId)) {
      modes.set(contribution.encounterId, contribution.resolutionMode);
    }
  }
  return modes;
}
