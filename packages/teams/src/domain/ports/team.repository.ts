import type { OrganizationId, TeamId } from "@futrob/shared-kernel";
import type { Team } from "../entities/team.ts";

export interface TeamRepository {
  findById(organizationId: OrganizationId, teamId: TeamId): Promise<Team | null>;
  findByIds(organizationId: OrganizationId, teamIds: readonly TeamId[]): Promise<readonly Team[]>;
  findByCreationKey(creationKey: string): Promise<Team | null>;
  listByOrganization?(organizationId: OrganizationId): Promise<readonly Team[]>;
  listByOrganizationPage?(
    organizationId: OrganizationId,
    input: {
      readonly limit: number;
      readonly after?: { readonly name: string; readonly id: TeamId };
    },
  ): Promise<{ readonly items: readonly Team[]; readonly hasMore: boolean }>;
  countByOrganization?(organizationId: OrganizationId): Promise<number>;
  save(team: Team): Promise<Team>;
}
