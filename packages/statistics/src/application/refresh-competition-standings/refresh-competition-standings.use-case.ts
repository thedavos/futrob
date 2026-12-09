import type { OfficialResultReaderPort } from "@futrob/results";
import {
  ok,
  type CompetitionId,
  type OrganizationId,
  type Result,
  type TransactionPort,
} from "@futrob/shared-kernel";
import type { TeamMatchContributionRepository } from "../../domain/ports/team-match-contribution.repository.ts";
import type { TeamPerformanceRankingLockPort } from "../../domain/ports/team-performance-ranking.repository.ts";
import { officialSlotTimes } from "../official-slot-times.ts";
import {
  saveCompetitionStandings,
  type SaveCompetitionStandingsDependencies,
} from "../save-competition-projections.ts";

export interface RefreshCompetitionStandingsInput {
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
}

export interface RefreshCompetitionStandingsOutput {
  readonly competitionId: CompetitionId;
}

export interface RefreshCompetitionStandingsDependencies extends SaveCompetitionStandingsDependencies {
  readonly officialResults: OfficialResultReaderPort;
  readonly teamContributions: Pick<TeamMatchContributionRepository, "listByCompetition">;
  readonly teamPerformanceLock?: TeamPerformanceRankingLockPort;
  readonly transaction: TransactionPort;
}

/**
 * Recomputes the official tables from the Team contributions already projected, with the
 * active deductions (ADR-0028). A points deduction changes no match, so it re-projects no
 * player or official result, nor rankings or team performance (#403); the stored tables equal
 * what a full rebuild would store. Runs under the competition lock, reusing the caller's
 * transaction and lock when it holds them.
 */
export class RefreshCompetitionStandingsUseCase {
  constructor(private readonly deps: RefreshCompetitionStandingsDependencies) {}

  execute(
    input: RefreshCompetitionStandingsInput,
  ): Promise<Result<RefreshCompetitionStandingsOutput, never>> {
    const lock = this.deps.teamPerformanceLock;
    if (!lock) return this.executeLocked(input);
    return this.deps.transaction.runInTransaction(() =>
      lock.runExclusive(input.competitionId, () => this.executeLocked(input)),
    );
  }

  private async executeLocked(
    input: RefreshCompetitionStandingsInput,
  ): Promise<Result<RefreshCompetitionStandingsOutput, never>> {
    const [contributions, officialResults] = await Promise.all([
      this.deps.teamContributions.listByCompetition(input.competitionId, input.organizationId),
      this.deps.officialResults.listByCompetition(input.competitionId, input.organizationId),
    ]);
    await saveCompetitionStandings(this.deps, {
      competitionId: input.competitionId,
      organizationId: input.organizationId,
      contributions,
      occurredAtBySlot: officialSlotTimes(officialResults),
    });
    return ok({ competitionId: input.competitionId });
  }
}
