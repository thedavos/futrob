import type { CompetitionId, EncounterId, OrganizationId } from "@futrob/shared-kernel";
import type { TeamMatchContribution } from "../entities/team-match-contribution.ts";

export interface TeamMatchContributionRepository {
  saveMany(contributions: readonly TeamMatchContribution[]): Promise<void>;
  deleteByEncounterRevision(input: {
    readonly encounterId: EncounterId;
    readonly revision: number | "all";
  }): Promise<void>;
  deleteByCompetition(competitionId: CompetitionId, organizationId: OrganizationId): Promise<void>;
  listByTeam(
    teamId: NonNullable<TeamMatchContribution["teamId"]>,
  ): Promise<TeamMatchContribution[]>;
  listByEncounter(encounterId: EncounterId): Promise<TeamMatchContribution[]>;
  listByCompetition(
    competitionId: CompetitionId,
    organizationId: OrganizationId,
  ): Promise<TeamMatchContribution[]>;
}
