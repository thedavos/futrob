import type {
  AuthorizationScopeDto,
  MemberAccessGrantDto,
  UpsertAccessGrantRequest,
} from "@futrob/api-contracts";

/** Where a new grant applies: one competition, or the whole organization. */
export type GrantScopeChoice =
  | { readonly kind: "competition"; readonly competitionId: string }
  | { readonly kind: "organization" };

/** One heading of the member's grant list. */
export type MemberGrantGroup =
  | { readonly kind: "organization"; readonly grants: readonly MemberAccessGrantDto[] }
  | {
      readonly kind: "competition";
      readonly competitionId: string;
      readonly name: string | null;
      readonly grants: readonly MemberAccessGrantDto[];
    }
  | { readonly kind: "other"; readonly grants: readonly MemberAccessGrantDto[] };

/**
 * Organization first, then each competition in the organization's own order (unknown ones
 * last), then team and encounter scopes, whose competition the grant does not carry.
 */
export function groupMemberGrants(
  grants: readonly MemberAccessGrantDto[],
  competitions: readonly { readonly id: string; readonly name: string }[],
): readonly MemberGrantGroup[] {
  const organization = grants.filter((grant) => grant.scopeType === "organization");
  const other = grants.filter(
    (grant) => grant.scopeType !== "organization" && grant.scopeType !== "competition",
  );
  const byCompetition = new Map<string, MemberAccessGrantDto[]>();
  for (const grant of grants) {
    if (grant.scopeType !== "competition") continue;
    byCompetition.set(grant.scopeId, [...(byCompetition.get(grant.scopeId) ?? []), grant]);
  }
  const known = competitions.filter((competition) => byCompetition.has(competition.id));
  const knownIds = new Set(known.map((competition) => competition.id));
  const competitionGroups: MemberGrantGroup[] = [
    ...known.map((competition) => ({
      kind: "competition" as const,
      competitionId: competition.id,
      name: competition.name.trim() || null,
      grants: byCompetition.get(competition.id) ?? [],
    })),
    ...[...byCompetition]
      .filter(([competitionId]) => !knownIds.has(competitionId))
      .map(([competitionId, scoped]) => ({
        kind: "competition" as const,
        competitionId,
        name: null,
        grants: scoped,
      })),
  ];
  return [
    ...(organization.length > 0 ? [{ kind: "organization" as const, grants: organization }] : []),
    ...competitionGroups,
    ...(other.length > 0 ? [{ kind: "other" as const, grants: other }] : []),
  ];
}

/** The scope query the API needs to find a grant again when revoking it. */
export function grantScopeQuery(grant: MemberAccessGrantDto): AuthorizationScopeDto {
  const organizationId = grant.organizationId ?? undefined;
  const competitionId = grant.competitionId ?? undefined;
  switch (grant.scopeType) {
    case "platform":
      return {};
    case "organization":
      return { organizationId: grant.scopeId };
    case "competition":
      return { organizationId, competitionId: grant.scopeId };
    case "team":
      return { organizationId, teamId: grant.scopeId };
    case "encounter":
      return { organizationId, competitionId, encounterId: grant.scopeId };
  }
}

export function grantRequest(input: {
  readonly organizationId: string;
  readonly actorId: string;
  readonly scope: GrantScopeChoice;
  readonly permission: string;
}): UpsertAccessGrantRequest {
  const base = {
    organizationId: input.organizationId,
    targetActorId: input.actorId,
    permission: input.permission,
    effect: "allow" as const,
  };
  return input.scope.kind === "competition"
    ? {
        ...base,
        competitionId: input.scope.competitionId,
        scopeType: "competition",
        scopeId: input.scope.competitionId,
      }
    : { ...base, scopeType: "organization", scopeId: input.organizationId };
}
