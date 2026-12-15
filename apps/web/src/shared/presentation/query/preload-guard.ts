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
import { allowedPermissionSet } from "@/context/permissions.ts";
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

/**
 * Verifies from already-cached, fresh `effective-access` reads that `actorId` is authorized for
 * `permission` within `(organizationId, competitionId)` before a route loader prefetches private
 * competition data.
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

  let hasOrgLevelPermission = false;
  for (const query of accessQueries) {
    if (query.state.status !== "success") continue;
    if (query.isStaleByTime(DEFAULT_QUERY_STALE_TIME_MS)) continue;
    const parsed = effectiveAccessSchema.safeParse(query.state.data);
    if (!parsed.success) continue;
    const data = parsed.data;
    if (data.actorId !== input.actorId) continue;
    if (data.scope.organizationId !== input.organizationId) continue;
    if (data.scope.encounterId) continue;
    if (!allowedPermissionSet(data).has(input.permission)) continue;

    if (data.scope.competitionId === input.competitionId) {
      return true;
    }
    if (!data.scope.competitionId && !data.scope.teamId) {
      hasOrgLevelPermission = true;
    }
  }

  return (
    hasOrgLevelPermission &&
    competitionKnownInFreshCache(client, input.organizationId, input.competitionId)
  );
}
