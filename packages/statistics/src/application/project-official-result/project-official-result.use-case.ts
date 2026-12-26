import type {
  EncounterIdentityReaderPort,
  OfficialResult,
  OfficialResultReaderPort,
} from "@futrob/results";
import {
  err,
  ok,
  type ClockPort,
  type Result,
  type TeamId,
  type TransactionPort,
} from "@futrob/shared-kernel";
import {
  OfficialResultNotFound,
  type ProjectOfficialResultError,
} from "../../domain/errors/project-official-result.errors.ts";
import type { CompetitionPointDeductionReaderPort } from "../../domain/ports/competition-point-deduction-reader.port.ts";
import type { CompetitionMatchRulesReaderPort } from "../../domain/ports/competition-match-rules-reader.port.ts";
import type { CompetitionStandingSnapshotRepository } from "../../domain/ports/competition-standing-snapshot.repository.ts";
import type { PlayerCompetitionStatsRepository } from "../../domain/ports/player-competition-stats.repository.ts";
import type { PlayerIdentityResolverPort } from "../../domain/ports/player-identity-resolver.port.ts";
import type { PlayerMatchContributionRepository } from "../../domain/ports/player-match-contribution.repository.ts";
import type { PlayerPersonalStatsRepository } from "../../domain/ports/player-personal-stats.repository.ts";
import type { TeamCompetitionStatsRepository } from "../../domain/ports/team-competition-stats.repository.ts";
import type { TeamMatchContributionRepository } from "../../domain/ports/team-match-contribution.repository.ts";
import type { PlayerMatchContribution } from "../../domain/entities/player-match-contribution.ts";
import type { TeamMatchContribution } from "../../domain/entities/team-match-contribution.ts";
import type { CompetitionStandingStructureReaderPort } from "../../domain/ports/competition-standing-structure-reader.port.ts";
import type { EncounterStageReaderPort } from "../../domain/ports/encounter-stage-reader.port.ts";
import {
  saveCompetitionStandings,
  savePlayerAggregates,
  saveTeamAggregate,
} from "../save-competition-projections.ts";
import { officialSlotTimes } from "../official-slot-times.ts";
import { addMatchedPlayerProfiles, addMatchedTeams } from "../matched-contribution-ids.ts";
import type { TeamPerformanceRankingLockPort } from "../../domain/ports/team-performance-ranking.repository.ts";
import type { RebuildTeamPerformanceRankingUseCase } from "../rebuild-team-performance-ranking/rebuild-team-performance-ranking.use-case.ts";
import type { RebuildCompetitionRankingsUseCase } from "../rebuild-competition-rankings/rebuild-competition-rankings.use-case.ts";
import { projectOfficialResultContributions } from "./project-official-result-projection.ts";

export type ProjectOfficialResultInput =
  | { readonly officialResultId: string }
  | { readonly encounterId: OfficialResult["encounterId"] };

export interface ProjectOfficialResultOutput {
  readonly officialResultId: string;
  readonly revision: number;
  readonly contributionsProjected: number;
  readonly matchedPlayerProfiles: number;
}

export interface ProjectOfficialResultDependencies {
  readonly officialResults: OfficialResultReaderPort;
  readonly encounterReader?: EncounterIdentityReaderPort;
  /** Stages of many Encounters in one read, for the points rules of each (#403). */
  readonly encounterStages?: EncounterStageReaderPort;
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
  readonly rebuildRankings?: Pick<RebuildCompetitionRankingsUseCase, "execute">;
  readonly teamPerformanceLock?: TeamPerformanceRankingLockPort;
  readonly rebuildTeamPerformance?: Pick<RebuildTeamPerformanceRankingUseCase, "execute">;
  readonly transaction: TransactionPort;
  readonly clock: ClockPort;
}

export class ProjectOfficialResultUseCase {
  constructor(private readonly deps: ProjectOfficialResultDependencies) {}

  async execute(
    input: ProjectOfficialResultInput,
  ): Promise<Result<ProjectOfficialResultOutput, ProjectOfficialResultError>> {
    const result =
      "officialResultId" in input
        ? await this.deps.officialResults.getById(input.officialResultId)
        : await this.deps.officialResults.getLatestByEncounter(input.encounterId);
    const lock = this.deps.teamPerformanceLock;
    if (!result || !lock) return this.executeLocked(input);
    return this.deps.transaction.runInTransaction(() =>
      lock.runExclusive(result.competitionId, () => this.executeLocked(input)),
    );
  }

  private async executeLocked(
    input: ProjectOfficialResultInput,
  ): Promise<Result<ProjectOfficialResultOutput, ProjectOfficialResultError>> {
    const officialResult =
      "officialResultId" in input
        ? await this.deps.officialResults.getById(input.officialResultId)
        : await this.deps.officialResults.getLatestByEncounter(input.encounterId);

    if (!officialResult) {
      return err(
        new OfficialResultNotFound({
          code: "statistics.official_result_not_found",
          message: "Official result was not found.",
        }),
      );
    }

    // A void can have removed all contributions. The source authority, not a max
    // projected revision, prevents an old approved event from resurrecting it.
    const latest = await this.deps.officialResults.getLatestByEncounter(officialResult.encounterId);
    if (
      latest &&
      (latest.revision > officialResult.revision ||
        latest.id !== officialResult.id ||
        latest.status !== officialResult.status)
    ) {
      return ok({
        officialResultId: officialResult.id,
        revision: officialResult.revision,
        contributionsProjected: 0,
        matchedPlayerProfiles: 0,
      });
    }

    const previousPlayers = await this.deps.contributions.listByEncounter(
      officialResult.encounterId,
    );
    const previousTeams = await this.deps.teamContributions.listByEncounter(
      officialResult.encounterId,
    );
    const projectedRevision = Math.max(
      previousPlayers.reduce(
        (maximum, contribution) => Math.max(maximum, contribution.revision),
        0,
      ),
      previousTeams.reduce((maximum, contribution) => Math.max(maximum, contribution.revision), 0),
    );
    if (projectedRevision > officialResult.revision) {
      return ok({
        officialResultId: officialResult.id,
        revision: officialResult.revision,
        contributionsProjected: 0,
        matchedPlayerProfiles: 0,
      });
    }

    const { players: nextPlayers, teams: nextTeams } = await projectOfficialResultContributions(
      this.deps,
      officialResult,
      previousTeams[0]?.resolutionMode,
    );
    const affectedPlayerProfiles = new Set<string>();
    addMatchedPlayerProfiles(affectedPlayerProfiles, previousPlayers);
    addMatchedPlayerProfiles(affectedPlayerProfiles, nextPlayers);
    const affectedTeams = new Set<TeamId>();
    addMatchedTeams(affectedTeams, previousTeams);
    addMatchedTeams(affectedTeams, nextTeams);

    await this.deps.transaction.runInTransaction(async () => {
      await this.deps.contributions.deleteByEncounterRevision({
        encounterId: officialResult.encounterId,
        revision: "all",
      });
      await this.deps.teamContributions.deleteByEncounterRevision({
        encounterId: officialResult.encounterId,
        revision: "all",
      });
      await this.deps.contributions.saveMany(nextPlayers);
      await this.deps.teamContributions.saveMany(nextTeams);
      await this.rebuildPlayerAggregates(officialResult, affectedPlayerProfiles);
      // One read of the competition's Team contributions feeds both the aggregates and the
      // tables (#403).
      const competitionTeams = await this.deps.teamContributions.listByCompetition(
        officialResult.competitionId,
        officialResult.organizationId,
      );
      await this.rebuildTeamAggregates(officialResult, affectedTeams, competitionTeams);
      await this.rebuildStandings(officialResult, competitionTeams);
    });

    if (this.deps.rebuildRankings) {
      await this.deps.rebuildRankings.execute({
        organizationId: officialResult.organizationId,
        competitionId: officialResult.competitionId,
      });
    }

    if (this.deps.rebuildTeamPerformance) {
      await this.deps.rebuildTeamPerformance.execute({
        organizationId: officialResult.organizationId,
        competitionId: officialResult.competitionId,
      });
    }

    return ok({
      officialResultId: officialResult.id,
      revision: officialResult.revision,
      contributionsProjected: nextPlayers.length,
      matchedPlayerProfiles: affectedPlayerProfiles.size,
    });
  }

  private async rebuildPlayerAggregates(
    officialResult: OfficialResult,
    affectedPlayerProfiles: ReadonlySet<string>,
  ): Promise<void> {
    if (affectedPlayerProfiles.size === 0) return;
    const updatedAt = this.deps.clock.now();
    const byPlayer = new Map<string, PlayerMatchContribution[]>();
    for (const contribution of await this.deps.contributions.listByPlayerProfiles([
      ...affectedPlayerProfiles,
    ])) {
      if (contribution.correlationStatus !== "matched" || contribution.playerProfileId === null) {
        continue;
      }
      const list = byPlayer.get(contribution.playerProfileId) ?? [];
      list.push(contribution);
      byPlayer.set(contribution.playerProfileId, list);
    }
    await savePlayerAggregates(this.deps, {
      competitionId: officialResult.competitionId,
      organizationId: officialResult.organizationId,
      players: [...affectedPlayerProfiles].map((playerProfileId) => {
        const personalContributions = byPlayer.get(playerProfileId) ?? [];
        return {
          playerProfileId,
          competitionContributions: personalContributions.filter(
            (contribution) => contribution.competitionId === officialResult.competitionId,
          ),
          personalContributions,
        };
      }),
      updatedAt,
    });
  }

  private async rebuildTeamAggregates(
    officialResult: OfficialResult,
    affectedTeams: ReadonlySet<TeamId>,
    competitionTeams: readonly TeamMatchContribution[],
  ): Promise<void> {
    const updatedAt = this.deps.clock.now();
    for (const teamId of affectedTeams) {
      await saveTeamAggregate(this.deps, {
        teamId,
        competitionId: officialResult.competitionId,
        organizationId: officialResult.organizationId,
        contributions: competitionTeams.filter(
          (contribution) =>
            contribution.correlationStatus === "matched" && contribution.teamId === teamId,
        ),
        updatedAt,
      });
    }
  }

  private async rebuildStandings(
    officialResult: OfficialResult,
    competitionTeams: readonly TeamMatchContribution[],
  ): Promise<void> {
    const officialResults = await this.deps.officialResults.listByCompetition(
      officialResult.competitionId,
      officialResult.organizationId,
    );
    await saveCompetitionStandings(this.deps, {
      competitionId: officialResult.competitionId,
      organizationId: officialResult.organizationId,
      contributions: competitionTeams,
      occurredAtBySlot: officialSlotTimes(officialResults),
    });
  }
}
