import type { QueryClient } from "@tanstack/react-query";
import {
  effectiveAccessSchema,
  type GetAccountDeletionResponse,
  type ListAccessibleCompetitionsResponse,
  type ListOrganizationCompetitionsResponse,
  type OnboardingStatusDto,
  type PermissionDto,
} from "@futrob/api-contracts";
import { accountDeletionGate } from "@futrob/sdk";
import { hasBrowserWindow } from "@futrob/ui";
import { z } from "zod";
import { authClient } from "@/modules/identity/auth-client.ts";
import { DEFAULT_QUERY_STALE_TIME_MS } from "./create-query-client.ts";
import { readIdentityEpoch } from "./identity-change.ts";
import { queryKeys } from "./query-keys.ts";
import { sessionActorId } from "./session-actor.ts";

const settledSession = z
  .object({
    data: sessionActorId,
    isPending: z.literal(false),
    isRefetching: z.literal(false),
    error: z.null().optional(),
  })
  .transform(({ data }) => data)
  .catch(null);

/**
 * Route loaders run before `_app` component gates (`PrivateContentGate`, `AccountDeletionGate`,
 * `OnboardingCompletedGate`). Return the signed-in actor only when the tab is visible, identity
 * transitions have settled, no cached `_app` gate is blocking, and the session store holds a
 * settled actor. Never starts a session network request from a loader.
 */
export function settledPreloadActorId(client: QueryClient): string | null {
  if (!hasBrowserWindow() || document.visibilityState !== "visible") return null;
  const identity = readIdentityEpoch();
  if (!identity || identity.pending) return null;

  const deletion = client.getQueryData<GetAccountDeletionResponse>(
    queryKeys.identity.accountDeletion(),
  );
  if (deletion && accountDeletionGate(deletion).kind !== "open") return null;

  const onboarding = client.getQueryData<OnboardingStatusDto>(
    queryKeys.identity.onboardingStatus(),
  );
  if (onboarding && onboarding.completed !== true) return null;

  return settledSession.parse(authClient.$store.atoms.session?.get());
}

function competitionKnownInFreshCache(
  client: QueryClient,
  organizationId: string,
  competitionId: string,
): boolean {
  const orgKeys = [
    queryKeys.competitions.byOrganizationSelector(organizationId),
    queryKeys.competitions.byOrganization(organizationId),
  ];
  for (const queryKey of orgKeys) {
    const query = client
      .getQueryCache()
      .find<ListOrganizationCompetitionsResponse>({ queryKey, exact: true });
    if (
      query &&
      query.state.status === "success" &&
      !query.isStaleByTime(DEFAULT_QUERY_STALE_TIME_MS) &&
      query.state.data?.competitions.some(
        (competition) =>
          competition.id === competitionId && competition.organizationId === organizationId,
      )
    ) {
      return true;
    }
  }

  const mine = client.getQueryCache().find<ListAccessibleCompetitionsResponse>({
    queryKey: queryKeys.competitions.mine(),
    exact: true,
  });
  if (
    mine &&
    mine.state.status === "success" &&
    !mine.isStaleByTime(DEFAULT_QUERY_STALE_TIME_MS) &&
    mine.state.data?.competitions.some(
      (item) =>
        item.competition.id === competitionId && item.competition.organizationId === organizationId,
    )
  ) {
    return true;
  }

  return false;
}

const competitionScopeKeySchema = z.object({
  organizationId: z.string().optional(),
  competitionId: z.string().optional(),
  teamId: z.string().optional(),
  encounterId: z.string().optional(),
});

const permissionListKeySchema = z.array(z.string());

/**
 * Verifies from already-cached, fresh `effective-access` reads that `actorId` is authorized for
 * `permission` within `(organizationId, competitionId)` before a route loader prefetches private
 * competition data.
 *
 * Precedence mirrors backend contextual resolution:
 * - Team-only and encounter-only scopes never authorize competition-wide route preloads.
 * - Any fresh competition-scoped denial (or error on the competition scope) overrides an
 *   organization-level grant.
 */
export function hasAuthorizedCompetitionPreloadScope(
  client: QueryClient,
  input: {
    readonly actorId: string;
    readonly organizationId: string;
    readonly competitionId: string;
    readonly permission: PermissionDto;
  },
): boolean {
  const accessQueries = client.getQueryCache().findAll({
    queryKey: [...queryKeys.authorization.all, "effective-access"],
  });

  let competitionAllowed = false;
  let orgAllowed = false;
  let orgDenied = false;

  for (const query of accessQueries) {
    if (query.state.status === "error") {
      const scopeEntry = competitionScopeKeySchema.safeParse(query.queryKey[2]);
      const queriedPermissions = permissionListKeySchema.safeParse(query.queryKey[3]);
      const coversPermission =
        !queriedPermissions.success || queriedPermissions.data.includes(input.permission);
      if (
        coversPermission &&
        scopeEntry.success &&
        scopeEntry.data.organizationId === input.organizationId &&
        scopeEntry.data.competitionId === input.competitionId &&
        !scopeEntry.data.teamId &&
        !scopeEntry.data.encounterId
      ) {
        return false;
      }
      continue;
    }
    if (query.state.status !== "success") continue;
    if (query.isStaleByTime(DEFAULT_QUERY_STALE_TIME_MS)) continue;
    const parsed = effectiveAccessSchema.safeParse(query.state.data);
    if (!parsed.success) continue;
    const data = parsed.data;
    if (data.actorId !== input.actorId) continue;
    if (data.scope.organizationId !== input.organizationId) continue;
    if (data.scope.teamId || data.scope.encounterId) continue;

    const decision = data.permissions.find((item) => item.permission === input.permission);
    if (!decision) continue;

    if (data.scope.competitionId === input.competitionId) {
      if (!decision.allowed) return false;
      competitionAllowed = true;
    } else if (!data.scope.competitionId) {
      if (!decision.allowed) {
        orgDenied = true;
      } else {
        orgAllowed = true;
      }
    }
  }

  if (competitionAllowed) return true;
  if (orgDenied) return false;

  return (
    orgAllowed && competitionKnownInFreshCache(client, input.organizationId, input.competitionId)
  );
}
