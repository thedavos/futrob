import type { CompetitionId, OrganizationId } from "@futrob/shared-kernel";
import type { RankingKind, RankingSnapshot } from "../entities/ranking-snapshot.ts";

export interface RankingSnapshotRepository {
  replaceForCompetition(
    competitionId: CompetitionId,
    organizationId: OrganizationId,
    snapshots: readonly RankingSnapshot[],
  ): Promise<void>;
  listByCompetition(
    competitionId: CompetitionId,
    organizationId: OrganizationId,
  ): Promise<RankingSnapshot[]>;
  findByCompetitionAndKind(
    competitionId: CompetitionId,
    organizationId: OrganizationId,
    kind: RankingKind,
  ): Promise<RankingSnapshot | null>;
  deleteByCompetition(competitionId: CompetitionId, organizationId: OrganizationId): Promise<void>;
}
