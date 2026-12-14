import { useState } from "react";
import { verifyMatchCenterAccess } from "@futrob/sdk";
import { z } from "zod";
import { hasBrowserWindow } from "@futrob/ui";
import {
  queryOptions,
  useQuery,
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import type {
  GetCurrentCompetitionFixtureResponse,
  GetMyNextEncounterResponse,
  ListCompetitionEncountersResponse,
} from "@futrob/api-contracts";
import { authClient } from "@/modules/identity/auth-client.ts";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import {
  shouldRetryQuery,
  DEFAULT_QUERY_STALE_TIME_MS,
} from "@/shared/presentation/query/create-query-client.ts";
import { readIdentityEpoch } from "@/shared/presentation/query/identity-change.ts";
import { sessionActorId } from "@/shared/presentation/query/session-actor.ts";
import { queryKeys, type MatchCenterScope } from "@/shared/presentation/query/query-keys.ts";
import { isRefusal } from "./encounter-queries.ts";

export type EncounterHeader = { readonly home: string; readonly away: string };

function summarySource<T>(client: QueryClient, queryKey: QueryKey, activeOnly: boolean) {
  const query = client
    .getQueryCache()
    .find<T>({ queryKey, exact: true, type: activeOnly ? "active" : "all" });
  if (
    !query ||
    query.state.status !== "success" ||
    query.isStaleByTime(DEFAULT_QUERY_STALE_TIME_MS)
  )
    return;
  return query.state.data;
}

type MatchCenterRead = Awaited<ReturnType<typeof readDetail>>;
function refused(value: MatchCenterRead | undefined): value is "forbidden" | "not_found" {
  return value === "forbidden" || value === "not_found";
}

/** Only the names of the two teams may be shown before the authorized composite arrives. */
export function cachedEncounterHeader(
  client: QueryClient,
  scope: MatchCenterScope,
  activeOnly = false,
): EncounterHeader | undefined {
  const { actorId, organizationId, competitionId, encounterId } = scope;
  if (
    !actorId ||
    refused(client.getQueryData<MatchCenterRead>(queryKeys.encounters.matchCenter(scope)))
  )
    return;
  const list = summarySource<ListCompetitionEncountersResponse>(
    client,
    queryKeys.encounters.competitionForActor(organizationId, competitionId, actorId),
    activeOnly,
  );
  const row =
    list?.competition.id === competitionId
      ? list.encounters.find((item) => item.encounterId === encounterId)
      : undefined;
  if (row) return { home: row.home.name, away: row.away.name };
  const next = summarySource<GetMyNextEncounterResponse>(
    client,
    queryKeys.players.nextEncounterForActor(actorId),
    activeOnly,
  )?.encounter;
  if (
    next?.competition.organizationId === organizationId &&
    next.competition.id === competitionId &&
    next.encounterId === encounterId
  ) {
    return { home: next.home.name, away: next.away.name };
  }
  const data = summarySource<GetCurrentCompetitionFixtureResponse>(
    client,
    queryKeys.scheduling.currentFixtureForActor(organizationId, competitionId, actorId),
    activeOnly,
  );
  const fixture = data?.fixture;
  if (
    !data ||
    !fixture ||
    fixture.status !== "active" ||
    fixture.organizationId !== organizationId ||
    fixture.competitionId !== competitionId
  )
    return;
  for (const stage of fixture.stages) {
    for (const round of stage.rounds) {
      const match = round.encounters.find((item) => item.id === encounterId);
      if (!match || match.closedWithoutResult) continue;
      const { home, away } = match;
      if (home.kind !== "team" || away.kind !== "team") return;
      const first = data.teams.find((team) => team.teamId === home.teamId);
      const second = data.teams.find((team) => team.teamId === away.teamId);
      if (first && second) return { home: first.name, away: second.name };
    }
  }
}

// Raw intent data is short-lived and never observed by the page. Only the
// consuming visit can authorize it, whether it is ready or still in flight.
function intentOptions(scope: MatchCenterScope) {
  return queryOptions({
    queryKey: [...queryKeys.encounters.matchCenter(scope), "intent"] as const,
    queryFn: ({ signal }) =>
      browserSdkClient().encounters.getMatchCenter(scope.organizationId, scope.encounterId, {
        signal,
      }),
    staleTime: 5_000,
    gcTime: 5_000,
    retry: false,
  });
}

async function readDetail(client: QueryClient, scope: MatchCenterScope, signal: AbortSignal) {
  const sdk = browserSdkClient();
  const intent = intentOptions(scope);
  try {
    const data = client.getQueryState(intent.queryKey)
      ? await client
          .fetchQuery(intent)
          .finally(() => client.removeQueries({ queryKey: intent.queryKey, exact: true }))
      : await sdk.encounters.getMatchCenter(scope.organizationId, scope.encounterId, { signal });
    const access = await verifyMatchCenterAccess(sdk, scope, data, signal);
    return access === "allowed" ? data : access;
  } catch (error) {
    // Replace old detail on refusal so even a later network failure cannot revive it.
    const refusal = error instanceof Error && isRefusal(error);
    if (refusal) return refusal;
    throw error;
  }
}

const settledSession = z
  .object({
    data: sessionActorId,
    isPending: z.literal(false),
    isRefetching: z.literal(false),
    error: z.null().optional(),
  })
  .transform(({ data }) => data)
  .catch(null);

/** Route loaders also run outside the private gate. Require a live, actor-scoped
 * list containing this encounter. Never start a session request from the loader. */
export function preloadMatchCenter(
  client: QueryClient,
  params: { orgId: string; competitionId: string; encounterId: string },
) {
  if (!hasBrowserWindow() || document.visibilityState !== "visible") return;
  const identity = readIdentityEpoch();
  if (!identity || identity.pending) return;
  const actorId = settledSession.parse(authClient.$store.atoms.session?.get());
  if (!actorId) return;
  const scope = {
    actorId,
    organizationId: params.orgId,
    competitionId: params.competitionId,
    encounterId: params.encounterId,
  };
  if (!cachedEncounterHeader(client, scope, true)) return;
  void client.prefetchQuery(intentOptions(scope));
}

export function useMatchCenterQuery(scope: MatchCenterScope) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.encounters.matchCenter(scope),
    queryFn: ({ signal }) => readDetail(client, scope, signal),
    staleTime: 0,
    structuralSharing: false,
    retry: shouldRetryQuery,
  });
  // A previous visit remains masked even if this visit's first request fails.
  // A later background network failure on the same screen preserves its draft.
  const [previous] = useState(() => query.data);
  const refusal = refused(query.data) ? query.data : null;
  const detail = query.data !== previous && !refused(query.data) ? query.data : undefined;
  const header = !detail && !query.isError ? cachedEncounterHeader(client, scope) : undefined;
  return { query, detail, header, refusal };
}
