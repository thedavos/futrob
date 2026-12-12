import type {
  GetExploreCompetitionResponse,
  ListMyMembershipsResponse,
} from "@futrob/api-contracts";
import { isPubliclyVisibleStatus } from "@futrob/public-portal";

export type ExploreViewerRelation = "manager" | "participant" | "visitor";

export const EXPLORE_ACTIONS = {
  manager: { view: true, share: true, manage: true, participating: false },
  participant: { view: true, share: true, manage: false, participating: true },
  visitor: { view: true, share: true, manage: false, participating: false },
} as const;

export function exploreViewerRelation(input: {
  readonly organizationId: string;
  readonly competitionId: string;
  readonly memberships: readonly {
    readonly organizationId: string;
    readonly role: "organizer" | "staff" | "member";
  }[];
  readonly accessibleCompetitionIds: readonly string[];
}): ExploreViewerRelation {
  const membership = input.memberships.find((item) => item.organizationId === input.organizationId);
  if (membership?.role === "organizer" || membership?.role === "staff") return "manager";
  if (input.accessibleCompetitionIds.includes(input.competitionId)) return "participant";
  return "visitor";
}

// Branding is independent of access. Membership is a fallback for older detail responses.
export function exploreDetailContext(
  { competition, organization }: GetExploreCompetitionResponse,
  memberships: ListMyMembershipsResponse["memberships"],
  canManage: boolean,
  accessibleCompetitionIds: readonly string[],
) {
  const identity = organization.id === competition.organizationId ? organization : undefined;
  const membership = memberships.find((m) => m.organizationId === identity?.id);
  const organizationSlug = identity?.slug ?? membership?.organizationSlug;
  const portal =
    organizationSlug && isPubliclyVisibleStatus(competition.status)
      ? { organizationSlug, competitionKey: competition.id }
      : null;
  const relation: ExploreViewerRelation = canManage
    ? "manager"
    : accessibleCompetitionIds.includes(competition.id)
      ? "participant"
      : "visitor";
  return {
    relation,
    portal,
    logo: identity?.logo ?? membership?.organizationLogo,
    sharePublic: portal !== null && competition.exploreListing === "listed",
  };
}
