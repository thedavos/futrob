import {
  type ClockPort,
  type CompetitionId,
  type EventPublisherPort,
  type OrganizationId,
  type TransactionPort,
} from "@futrob/shared-kernel";
import { RANKING_KINDS } from "../../domain/entities/ranking-snapshot.ts";
import { buildCompetitionRankings } from "../../domain/policies/build-competition-rankings.ts";
import type { CompetitionRankingEligibilityReaderPort } from "../../domain/ports/competition-ranking-eligibility-reader.port.ts";
import type { PlayerMatchContributionRepository } from "../../domain/ports/player-match-contribution.repository.ts";
import type { RankingSnapshotRepository } from "../../domain/ports/ranking-snapshot.repository.ts";
import type { TeamMatchContributionRepository } from "../../domain/ports/team-match-contribution.repository.ts";

export interface RebuildCompetitionRankingsInput {
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
}

export interface RebuildCompetitionRankingsDependencies {
  readonly contributions: PlayerMatchContributionRepository;
  readonly teamContributions: TeamMatchContributionRepository;
  readonly rankings: RankingSnapshotRepository;
  readonly eligibility?: CompetitionRankingEligibilityReaderPort;
  readonly eventPublisher: EventPublisherPort;
  readonly transaction: TransactionPort;
  readonly clock: ClockPort;
}

export class RebuildCompetitionRankingsUseCase {
  constructor(private readonly deps: RebuildCompetitionRankingsDependencies) {}

  async execute(input: RebuildCompetitionRankingsInput): Promise<void> {
    const playerContributions = await this.deps.contributions.listByCompetition(
      input.competitionId,
      input.organizationId,
    );
    const teamContributions = await this.deps.teamContributions.listByCompetition(
      input.competitionId,
      input.organizationId,
    );

    const eligibility =
      (await this.deps.eligibility?.getRankingEligibility(input.competitionId)) ?? undefined;

    const snapshots =
      playerContributions.length === 0 && teamContributions.length === 0
        ? []
        : buildCompetitionRankings({
            competitionId: input.competitionId,
            organizationId: input.organizationId,
            playerContributions,
            teamContributions,
            eligibility,
            updatedAt: this.deps.clock.now(),
          });

    await this.deps.transaction.runInTransaction(async () => {
      await this.deps.rankings.replaceForCompetition(
        input.competitionId,
        input.organizationId,
        snapshots,
      );
    });

    // Always publish the closed kind set so consumers invalidate after a full clear.
    await this.deps.eventPublisher.publish({
      eventName: "statistics.rankings-updated",
      occurredAt: this.deps.clock.now().toISOString(),
      payload: {
        competitionId: input.competitionId,
        kinds: [...RANKING_KINDS],
      },
    });
  }
}
