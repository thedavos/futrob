import { useContext } from "react";
import {
  hashKey,
  useQuery,
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { z } from "zod";
import {
  getMyGameProfileQuerySchema,
  getMyPlayerInsightsQuerySchema,
  type GetMyGameProfileQuery,
} from "@futrob/api-contracts";
import { useExternalSync } from "@futrob/ui";
import { clientHttpErrorSchema } from "@/shared/infrastructure/http/client-http-error.ts";
import { queryKeys, type PlayerInsightsKeyScope } from "@/shared/presentation/query/query-keys.ts";
import { SessionActorContext } from "@/shared/presentation/query/session-actor.ts";
import { statisticsBrowserClient } from "@/modules/statistics/presentation/statistics-browser-client.ts";

const insightsKey = z.tuple([
  z.literal(queryKeys.playerInsights.all[0]),
  z.object({ actorId: z.string().nullable(), account: z.string().nullable() }),
]);

/** The free profile shares its prefix with the premium five-against-five read. */
function isPremiumProfile(key: QueryKey) {
  if (key[0] !== "game-data" || key[1] !== "me" || key[2] !== "game-profile") return false;
  return getMyGameProfileQuerySchema.safeParse(key[3]).data?.includeInsights === "true";
}

function isInsights({ queryKey }: { readonly queryKey: QueryKey }) {
  return queryKey[0] === queryKeys.playerInsights.all[0];
}

/** Drops every Player Plus answer: the analysis, the card and the five-against-five read. */
export function purgePlayerInsights(client: QueryClient): void {
  client.removeQueries({
    predicate: (query) => isInsights(query) || isPremiumProfile(query.queryKey),
  });
}

/**
 * The server refused one read, so no earlier answer may stay. Removing a query that is on screen
 * would leave its reader showing the old answer or waiting forever: mounted analysis takes the
 * same refusal, without another request, and the mounted profile asks the server again.
 */
function refusePlayerInsights(client: QueryClient, refusedHash: string, error: Error): void {
  for (const query of client.getQueryCache().findAll({ predicate: isInsights })) {
    if (query.queryHash === refusedHash) {
      // Its own fetch is about to settle with this error.
      query.setState({ data: undefined, dataUpdatedAt: 0 });
    } else if (query.isActive()) {
      void query.cancel({ silent: true });
      query.setState({
        data: undefined,
        dataUpdatedAt: 0,
        error,
        status: "error",
        fetchStatus: "idle",
      });
    } else client.getQueryCache().remove(query);
  }
  const premiumProfile = {
    predicate: (query: { readonly queryKey: QueryKey }) => isPremiumProfile(query.queryKey),
  };
  client.removeQueries({ ...premiumProfile, type: "inactive" });
  void client.resetQueries(premiumProfile);
}

/** Drops the analysis kept for another actor or another set of linked accounts. */
export function purgeOtherPlayersInsights(
  client: QueryClient,
  current: Pick<PlayerInsightsKeyScope, "actorId" | "account">,
): void {
  client.removeQueries({
    queryKey: queryKeys.playerInsights.all,
    predicate: ({ queryKey }) => {
      const owner = insightsKey.safeParse(queryKey.slice(0, 2)).data?.[1];
      return owner?.actorId !== current.actorId || owner.account !== current.account;
    },
  });
}

/**
 * Keeps the query cache, which outlives this screen, free of analysis the player may no longer
 * see. `access` is `unknown` while the plan read is pending or failed: nothing is dropped then.
 */
export function useProtectedInsightsCache(
  access: "granted" | "denied" | "unknown",
  account: string | null,
): void {
  const client = useQueryClient();
  const actorId = useContext(SessionActorContext);
  useExternalSync(() => {
    if (access === "denied") purgePlayerInsights(client);
    else purgeOtherPlayersInsights(client, { actorId, account });
  }, [client, access, actorId, account]);
}

export type InsightsRefusal = "not_in_plan" | "club_forbidden" | "forbidden";

/** Why the server refused, or `null` when the read can simply be tried again. */
export function insightsRefusal(error: Error | null): InsightsRefusal | null {
  if (!error) return null;
  const parsed = clientHttpErrorSchema.safeParse(error).data;
  if (parsed?.status === 402) return "not_in_plan";
  if (parsed?.status !== 403) return null;
  return "code" in error && error.code === "analytics.player_club_forbidden"
    ? "club_forbidden"
    : "forbidden";
}

export type PlayerInsightsScope = PlayerInsightsKeyScope & {
  /** False while the free profile, which shares the club window, is still settling. */
  readonly ready: boolean;
};

export function usePlayerInsightsScope(input: {
  readonly period: Pick<GetMyGameProfileQuery, "externalClubId" | "from" | "to">;
  readonly account: string | null;
  readonly active: boolean;
  readonly ready: boolean;
}): PlayerInsightsScope {
  return {
    actorId: useContext(SessionActorContext),
    account: input.account,
    externalClubId: input.period.externalClubId ?? null,
    from: input.period.from ?? null,
    to: input.period.to ?? null,
    hasPlayerPlusAccess: input.active,
    ready: input.ready,
  };
}

function useInsightsQuery<T>(
  scope: PlayerInsightsScope,
  keyOf: (scope: PlayerInsightsKeyScope) => QueryKey,
  read: (
    query: z.infer<typeof getMyPlayerInsightsQuerySchema>,
    options: { readonly signal: AbortSignal },
  ) => Promise<T>,
) {
  const client = useQueryClient();
  const { ready, ...keyScope } = scope;
  const { externalClubId, from, to, hasPlayerPlusAccess } = keyScope;
  const queryKey = keyOf(keyScope);
  return useQuery({
    queryKey,
    enabled: ready && hasPlayerPlusAccess && externalClubId !== null,
    retry: false,
    queryFn: async ({ signal }) => {
      try {
        const query = getMyPlayerInsightsQuerySchema.parse({
          externalClubId,
          from: from ?? undefined,
          to: to ?? undefined,
        });
        return await read(query, { signal });
      } catch (error) {
        if (error instanceof Error && insightsRefusal(error)) {
          // The server decides on every request: what an earlier answer showed is gone too.
          refusePlayerInsights(client, hashKey(queryKey), error);
          if (insightsRefusal(error) === "not_in_plan") {
            void client.invalidateQueries({ queryKey: queryKeys.billing.playerPlan() });
          }
        }
        throw error;
      }
    },
  });
}

export function usePlayerInsightsQuery(scope: PlayerInsightsScope) {
  return useInsightsQuery(scope, queryKeys.playerInsights.report, (query, options) =>
    statisticsBrowserClient.getMyPlayerInsights(query, options),
  );
}

export function usePlayerCardQuery(scope: PlayerInsightsScope) {
  return useInsightsQuery(scope, queryKeys.playerInsights.card, (query, options) =>
    statisticsBrowserClient.getMyPlayerCard(query, options),
  );
}

/** Mount it with the chosen teammate; clearing the choice unmounts the reader. */
export function useTeammateComparisonQuery(scope: PlayerInsightsScope, teammateId: string) {
  return useInsightsQuery(
    scope,
    (key) => queryKeys.playerInsights.teammate(key, teammateId),
    (query, options) =>
      statisticsBrowserClient.getMyTeammateComparison({ ...query, teammateId }, options),
  );
}
