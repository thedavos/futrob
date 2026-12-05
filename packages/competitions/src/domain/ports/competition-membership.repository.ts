import type { ActorId, CompetitionId, OrganizationId } from "@futrob/shared-kernel";
import type {
  CompetitionMembership,
  CompetitionMembershipRole,
} from "../entities/competition-membership.ts";

export interface CompetitionMembershipRepository {
  add(membership: CompetitionMembership): Promise<CompetitionMembership>;
  updateRole(membership: CompetitionMembership): Promise<CompetitionMembership>;
  findByCompetitionAndActor(
    competitionId: CompetitionId,
    actorId: ActorId,
  ): Promise<CompetitionMembership | null>;
  listByActor(actorId: ActorId): Promise<readonly CompetitionMembership[]>;
  listForOrganizationActors(
    organizationId: OrganizationId,
    actorIds: readonly ActorId[],
  ): Promise<readonly CompetitionMembership[]>;
  /** Distinct actors holding `role` in any of the organization's competitions. */
  listActorIdsByRole(
    organizationId: OrganizationId,
    role: CompetitionMembershipRole,
  ): Promise<readonly ActorId[]>;
}
