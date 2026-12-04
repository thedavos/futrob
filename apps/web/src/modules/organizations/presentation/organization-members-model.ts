import type {
  MemberCompetitionAccessDto,
  OrganizationMemberDto,
  OrgMembershipRoleDto,
} from "@futrob/api-contracts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
export type MemberCompetitionAccess = MemberCompetitionAccessDto;

export type OrganizationMemberView = {
  readonly id: string;
  readonly name: string;
  readonly email: string | null;
  readonly role: OrgMembershipRoleDto;
  readonly joinedAt: string | null;
  readonly access: MemberCompetitionAccess;
};

/** Which management controls the viewer may use; the product API re-checks every call. */
export type MemberAccessManagement = {
  readonly organizationId: string;
  readonly roles: boolean;
  readonly grants: boolean;
};

export type MembersSectionState<T> =
  | { readonly kind: "loading" }
  | { readonly kind: "error"; readonly retry: () => void }
  | { readonly kind: "denied" }
  | { readonly kind: "unavailable" }
  | {
      readonly kind: "data";
      readonly items: readonly T[];
      readonly refresh:
        | { readonly kind: "idle" }
        | { readonly kind: "pending" }
        | { readonly kind: "error"; readonly retry: () => void };
    };

export type MemberRoleFilter = "all" | OrgMembershipRoleDto;

function searchValue(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

export function filterOrganizationMembers(
  members: readonly OrganizationMemberView[],
  query: string,
  role: MemberRoleFilter,
): readonly OrganizationMemberView[] {
  const search = searchValue(query.trim());
  return members.filter(
    (member) =>
      (role === "all" || member.role === role) &&
      [member.name, member.email ?? ""].some((value) => searchValue(value).includes(search)),
  );
}

/**
 * A short, non-secret handle derived from the invitation id, so an organizer can tell
 * same-day links apart when creating, listing and revoking them. Never the token.
 */
export function invitationReference(invitationId: string): string {
  return `#${invitationId
    .replace(/[^0-9a-z]/gi, "")
    .slice(-6)
    .toUpperCase()}`;
}

export function formatMemberDate(value: string, locale: string, withTime = false): string {
  return getDateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: withTime ? "short" : undefined,
    timeZone: "UTC",
  }).format(new Date(value));
}

export function organizationMemberView(
  member: OrganizationMemberDto,
  fallbackName: string,
): OrganizationMemberView {
  return {
    id: member.actorId,
    name: member.displayName?.trim() || fallbackName,
    email: member.email,
    role: member.role,
    joinedAt: member.joinedAt,
    access: member.access,
  };
}
