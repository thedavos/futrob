import { workspaceContextPath, type WorkspaceContext } from "@futrob/sdk";

const INVITATION_LINK = "/invitations/accept/";
const ROSTER_INVITATION_LINK = "/roster-invitations/accept/";

export function invitationLinkRoute(token: string): string {
  return INVITATION_LINK + encodeURIComponent(token);
}

export function rosterInvitationLinkRoute(token: string): string {
  return ROSTER_INVITATION_LINK + encodeURIComponent(token);
}

/** Routes the session gate returns to resume an invitation saved before sign-in or onboarding. */
export function isInvitationLinkRoute(route: string): boolean {
  return route.startsWith(INVITATION_LINK) || route.startsWith(ROSTER_INVITATION_LINK);
}

/** Where an accepted invitation leads: the organization or the competition it named. */
export function invitationDestinationRoute(
  destination: Exclude<WorkspaceContext, { readonly kind: "personal" }>,
): string {
  return workspaceContextPath(destination);
}
