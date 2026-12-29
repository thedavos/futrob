import type { EffectiveAccessDto, PermissionDto } from "@futrob/api-contracts";

/** DTO permission strings — not @futrob/organizations (AC-MOB-003). */
export const MOBILE_PERMISSION = {
  organizationsRead: "organizations.read",
  organizationsUpdate: "organizations.update",
  organizationsMembershipsRead: "organizations.memberships.read",
  organizationsInvitationsManage: "organizations.invitations.manage",
  organizationsRolesManage: "authorization.roles.manage",
  competitionsRead: "competitions.read",
  competitionsSanctionsRead: "competitions.sanctions.read",
  competitionsUpdate: "competitions.update",
  competitionsPublish: "competitions.publish",
  competitionsParticipantsRead: "competitions.participants.read",
  teamsRead: "teams.read",
  teamsCreate: "teams.create",
  teamsRosterRead: "teams.roster.read",
  teamsRosterManage: "teams.roster.manage",
  teamsRosterRolesManage: "teams.roster.roles.manage",
  teamsInvitationsManage: "teams.roster.invitations.manage",
  teamsExternalClubRead: "teams.external-club.read",
  teamsExternalClubManage: "teams.external-club.manage",
  encountersRead: "encounters.read",
  /** Speaks for a Team in its Encounter's official selection. */
  encountersOfficialSelectionPropose: "encounters.official-selection.propose",
  encountersOfficialSelectionResolve: "encounters.official-selection.resolve",
  /** Reviews and resolves selection disputes. */
  encountersResultsApprove: "encounters.results.approve",
  statisticsRead: "statistics.read",
} as const satisfies Record<string, PermissionDto>;

export const SHELL_PERMISSIONS = [
  MOBILE_PERMISSION.organizationsRead,
  MOBILE_PERMISSION.organizationsUpdate,
  MOBILE_PERMISSION.organizationsMembershipsRead,
  MOBILE_PERMISSION.organizationsInvitationsManage,
  MOBILE_PERMISSION.organizationsRolesManage,
  MOBILE_PERMISSION.competitionsRead,
  MOBILE_PERMISSION.competitionsSanctionsRead,
  MOBILE_PERMISSION.competitionsUpdate,
  MOBILE_PERMISSION.competitionsPublish,
  MOBILE_PERMISSION.competitionsParticipantsRead,
  MOBILE_PERMISSION.teamsRead,
  MOBILE_PERMISSION.teamsCreate,
  MOBILE_PERMISSION.teamsRosterRead,
  MOBILE_PERMISSION.teamsRosterManage,
  MOBILE_PERMISSION.teamsRosterRolesManage,
  MOBILE_PERMISSION.teamsInvitationsManage,
  MOBILE_PERMISSION.teamsExternalClubRead,
  MOBILE_PERMISSION.teamsExternalClubManage,
  MOBILE_PERMISSION.encountersRead,
  MOBILE_PERMISSION.encountersResultsApprove,
  MOBILE_PERMISSION.statisticsRead,
] as const satisfies readonly PermissionDto[];

export function scopeForDestination(
  destination:
    | { readonly kind: "player" | "picker" | "personal" }
    | { readonly kind: "organization"; readonly organizationId: string }
    | {
        readonly kind: "competition";
        readonly organizationId: string;
        readonly competitionId: string;
      },
) {
  if (destination.kind === "organization") return { organizationId: destination.organizationId };
  if (destination.kind === "competition")
    return {
      organizationId: destination.organizationId,
      competitionId: destination.competitionId,
    };
  return {};
}

export function allowedPermissionSet(
  access: EffectiveAccessDto | null | undefined,
): ReadonlySet<string> {
  return new Set(
    access?.permissions
      .filter((permission) => permission.allowed)
      .map((permission) => permission.permission) ?? [],
  );
}
