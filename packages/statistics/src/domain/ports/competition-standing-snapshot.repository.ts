import type { CompetitionId, OrganizationId } from "@futrob/shared-kernel";
import type { CompetitionStandingSnapshot } from "../entities/competition-standing-snapshot.ts";

export interface CompetitionStandingSnapshotRepository {
  upsert(snapshot: CompetitionStandingSnapshot): Promise<void>;
  findByCompetition(
    competitionId: CompetitionId,
    organizationId: OrganizationId,
  ): Promise<CompetitionStandingSnapshot | null>;
  deleteByCompetition(competitionId: CompetitionId, organizationId: OrganizationId): Promise<void>;
}
