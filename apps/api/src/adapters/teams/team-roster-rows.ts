import { rosterMembershipRoleSchema } from "@futrob/api-contracts";
import { asActorId, asCompetitionId, asOrganizationId, asTeamId } from "@futrob/shared-kernel";
import type { ActiveTeamPreference, CompetitionRosterMembership, Team } from "@futrob/teams";

export function rehydrateTeam(row: {
  id: string;
  organization_id: string;
  name: string;
  created_at: Date | string;
  created_by_actor_id: string;
  creation_key: string | null;
}): Team {
  return {
    id: asTeamId(row.id),
    organizationId: asOrganizationId(row.organization_id),
    name: row.name,
    createdAt: new Date(row.created_at),
    createdByActorId: asActorId(row.created_by_actor_id),
    creationKey: row.creation_key,
  };
}

export function rehydrateRoster(row: {
  id: string;
  organization_id: string;
  competition_id: string;
  team_id: string;
  player_profile_id: string;
  game_account_id: string | null;
  role: string;
  created_at: Date | string;
}): CompetitionRosterMembership {
  return {
    id: row.id,
    organizationId: asOrganizationId(row.organization_id),
    competitionId: asCompetitionId(row.competition_id),
    teamId: asTeamId(row.team_id),
    playerProfileId: row.player_profile_id,
    gameAccountId: row.game_account_id,
    role: rosterMembershipRoleSchema.parse(row.role),
    createdAt: new Date(row.created_at),
  };
}

export function rehydratePreference(row: {
  actor_id: string;
  roster_membership_id: string;
  updated_at: Date | string;
}): ActiveTeamPreference {
  return {
    actorId: asActorId(row.actor_id),
    rosterMembershipId: row.roster_membership_id,
    updatedAt: new Date(row.updated_at),
  };
}
