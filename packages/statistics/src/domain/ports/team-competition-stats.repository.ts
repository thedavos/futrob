import type { CompetitionId, OrganizationId, TeamId } from "@futrob/shared-kernel";
import type { TeamCompetitionStats } from "../entities/team-competition-stats.ts";

export interface TeamCompetitionStatsRepository {
  upsert(stats: TeamCompetitionStats): Promise<void>;
  findByTeamAndCompetition(
    teamId: TeamId,
    competitionId: CompetitionId,
    organizationId: OrganizationId,
  ): Promise<TeamCompetitionStats | null>;
  listByCompetition(
    competitionId: CompetitionId,
    organizationId: OrganizationId,
  ): Promise<TeamCompetitionStats[]>;
  /** A Team left without official contributions in the competition has no row (#359). */
  deleteByTeamAndCompetition(
    teamId: TeamId,
    competitionId: CompetitionId,
    organizationId: OrganizationId,
  ): Promise<void>;
  deleteByCompetition(competitionId: CompetitionId, organizationId: OrganizationId): Promise<void>;
}
