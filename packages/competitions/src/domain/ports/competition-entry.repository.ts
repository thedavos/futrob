import type { CompetitionId, OrganizationId, TeamId } from "@futrob/shared-kernel";
import type { CompetitionEntry } from "../entities/competition-entry.ts";

export interface CompetitionEntryRepository {
  findById(organizationId: OrganizationId, entryId: string): Promise<CompetitionEntry | null>;
  findByCompetitionAndTeam(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
    teamId: TeamId,
  ): Promise<CompetitionEntry | null>;
  findByCreationKey(creationKey: string): Promise<CompetitionEntry | null>;
  countApprovedByCompetition(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
  ): Promise<number>;
  listByCompetition?(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
  ): Promise<readonly CompetitionEntry[]>;
  /** Entries of the given Teams alone, in every status and in no particular order. */
  listByCompetitionAndTeams?(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
    teamIds: readonly TeamId[],
  ): Promise<readonly CompetitionEntry[]>;
  listByCompetitions?(
    organizationId: OrganizationId,
    competitionIds: readonly CompetitionId[],
  ): Promise<readonly CompetitionEntry[]>;
  /** Entries of the exact `(organizationId, competitionId, teamId)` refs, in no particular order. */
  listByCompetitionTeams?(
    refs: readonly {
      readonly organizationId: OrganizationId;
      readonly competitionId: CompetitionId;
      readonly teamId: TeamId;
    }[],
  ): Promise<readonly CompetitionEntry[]>;
  listApprovedTeamIdsByCompetition?(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
  ): Promise<readonly TeamId[]>;
  save(entry: CompetitionEntry): Promise<CompetitionEntry>;
  remove?(organizationId: OrganizationId, entryId: string): Promise<boolean>;
}
