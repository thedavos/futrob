import { useContext } from "react";
import {
  hashKey,
  queryOptions,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import {
  getMyGameProfileQuerySchema,
  getMyMatchesQuerySchema,
  getMyStatisticsQuerySchema,
  type GetMyGameProfileResponse,
  type GetMyMatchesQuery,
  type GetMyRecentMatchesResponse,
  type GetMyPlayerProfileResponse,
  type GameDataProviderKeyQuery,
  type GetMyGameProfileQueryInput,
  type GetMyStatisticsQuery,
  type GetMyStatisticsResponse,
  type PlayerRecentProviderMatchDto,
} from "@futrob/api-contracts";
import { clientHttpErrorSchema } from "@/shared/infrastructure/http/client-http-error.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import {
  isHttpRefusalError,
  purgeSiblingScopeOnRefusal,
  scopedPlaceholderData,
} from "@/shared/presentation/query/scoped-placeholder-data.ts";
import { SessionActorContext } from "@/shared/presentation/query/session-actor.ts";
import {
  statisticsBrowserClient,
  type GetMyRecentMatchBrowserInput,
} from "@/modules/statistics/presentation/statistics-browser-client.ts";

const RECENT_MATCH_DETAIL_STALE_TIME_MS = 30_000;

export function useMyStatisticsQuery(filters: GetMyStatisticsQuery = {}) {
  const actorId = useContext(SessionActorContext);
  const queryClient = useQueryClient();
  const query = getMyStatisticsQuerySchema.parse(filters);
  const queryKey = [...queryKeys.statistics.me(query), actorId] as const;
  return useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      try {
        return await statisticsBrowserClient.getMyStatistics(query, { signal });
      } catch (error) {
        if (error instanceof Error && isHttpRefusalError(error)) {
          purgeSiblingScopeOnRefusal(
            queryClient,
            [...queryKeys.statistics.all, "me", "summary"],
            hashKey(queryKey),
          );
          queryClient
            .getQueryCache()
            .find({ queryKey, exact: true })
            ?.setState({ data: undefined, dataUpdatedAt: 0 });
        }
        throw error;
      }
    },
    placeholderData: scopedPlaceholderData<GetMyStatisticsResponse, typeof queryKey>({
      queryClient,
      isSameScope: (previousKey) => {
        if (
          previousKey[0] !== "statistics" ||
          previousKey[1] !== "me" ||
          previousKey[2] !== "summary"
        ) {
          return false;
        }
        if (previousKey[4] !== actorId) return false;
        const parsed = getMyStatisticsQuerySchema.safeParse(previousKey[3]);
        return parsed.success && parsed.data.competitionId === query.competitionId;
      },
    }),
  });
}

export function useMyMatchesQuery(filters: Partial<GetMyMatchesQuery> = {}) {
  const actorId = useContext(SessionActorContext);
  const queryClient = useQueryClient();
  const query = getMyMatchesQuerySchema.parse(filters);
  const queryKey = [...queryKeys.statistics.meMatches(query), actorId] as const;
  type Page = Awaited<ReturnType<typeof statisticsBrowserClient.getMyMatches>>;
  type Pages = InfiniteData<Page, string | undefined>;
  return useInfiniteQuery<Page, Error, Pages, typeof queryKey, string | undefined>({
    queryKey,
    queryFn: async ({ pageParam, signal }) => {
      try {
        return await statisticsBrowserClient.getMyMatches(
          {
            ...query,
            cursor: pageParam,
          },
          { signal },
        );
      } catch (error) {
        if (error instanceof Error && isHttpRefusalError(error)) {
          purgeSiblingScopeOnRefusal(
            queryClient,
            [...queryKeys.statistics.all, "me", "matches"],
            hashKey(queryKey),
          );
          queryClient
            .getQueryCache()
            .find({ queryKey, exact: true })
            ?.setState({ data: undefined, dataUpdatedAt: 0 });
        }
        throw error;
      }
    },
    initialPageParam: undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    placeholderData: scopedPlaceholderData<Pages, typeof queryKey>({
      queryClient,
      isSameScope: (previousKey) => {
        if (
          previousKey[0] !== "statistics" ||
          previousKey[1] !== "me" ||
          previousKey[2] !== "matches"
        ) {
          return false;
        }
        if (previousKey[4] !== actorId) return false;
        const parsed = getMyMatchesQuerySchema.safeParse(previousKey[3]);
        return parsed.success && parsed.data.competitionId === query.competitionId;
      },
    }),
  });
}

// The session gate purges the cache on a change of actor. Also isolate the EA
// results when the same player edits or replaces one of their identifiers.
export function playerDataScope(player?: GetMyPlayerProfileResponse) {
  if (!player?.profile) return undefined;
  return JSON.stringify([
    player.profile.id,
    player.gameAccounts.map((a) => [
      a.id,
      a.platform,
      a.gameEdition,
      a.identifier,
      a.providerExternalPlayerId,
    ]),
  ]);
}

function scopedKey(key: readonly unknown[], scope?: string) {
  return scope ? [...key, scope] : key;
}

export function recentMatchesKey(externalClubId?: string, scope?: string) {
  return scopedKey(queryKeys.gameData.meRecentMatches(externalClubId), scope);
}

export function useMyRecentMatchesQuery(externalClubId?: string, enabled = true, scope?: string) {
  return useQuery({
    queryKey: recentMatchesKey(externalClubId, scope),
    queryFn: ({ signal }) =>
      statisticsBrowserClient.getMyRecentMatches(externalClubId ? { externalClubId } : {}, {
        signal,
      }),
    enabled,
    retry: false,
  });
}

export function useMyGameProfileQuery(
  filters: GetMyGameProfileQueryInput = {},
  enabled = true,
  scope?: string,
) {
  const actorId = useContext(SessionActorContext);
  const queryClient = useQueryClient();
  const query = getMyGameProfileQuerySchema.parse(filters);
  const baseKey = scopedKey(queryKeys.gameData.meGameProfile(query), scope);
  const queryKey = scope ? ([...baseKey, actorId] as const) : baseKey;
  return useQuery({
    queryKey,
    // Keep the previous non-empty sample only for period changes within the same session,
    // player account set, and EA club.
    placeholderData: scopedPlaceholderData<GetMyGameProfileResponse, typeof queryKey>({
      enabled: Boolean(scope && enabled && query.externalClubId && query.from),
      queryClient,
      isSameScope: (previousKey) => {
        if (
          previousKey[0] !== "game-data" ||
          previousKey[1] !== "me" ||
          previousKey[2] !== "game-profile"
        ) {
          return false;
        }
        if (previousKey.length < 6) return false;
        const prevScope = previousKey[4];
        const prevActorId = previousKey[5];
        if (prevActorId !== actorId || prevScope !== scope) return false;
        const parsed = getMyGameProfileQuerySchema.safeParse(previousKey[3]);
        return parsed.success && parsed.data.externalClubId === query.externalClubId;
      },
      allow: (previous) => previous.status === "ready" && previous.profile.sampleSize > 0,
    }),
    queryFn: async ({ signal }) => {
      try {
        return await statisticsBrowserClient.getMyGameProfile(query, { signal });
      } catch (error) {
        if (error instanceof Error && isHttpRefusalError(error)) {
          purgeSiblingScopeOnRefusal(
            queryClient,
            [...queryKeys.gameData.all, "me", "game-profile"],
            hashKey(queryKey),
          );
          queryClient
            .getQueryCache()
            .find({ queryKey, exact: true })
            ?.setState({ data: undefined, dataUpdatedAt: 0 });
        }
        throw error;
      }
    },
    enabled,
    retry: false,
  });
}

function accessDenied(error: Error | null) {
  if (!error) return false;
  const status = clientHttpErrorSchema.safeParse(error).data?.status;
  return status === 401 || status === 403;
}

export function usePlayerStatisticsProfile(
  filters: Omit<GetMyGameProfileQueryInput, "includeInsights">,
  profileReady: boolean,
  active: boolean,
  scope?: string,
) {
  // Each selection has its own basic profile, even if billing was already resolved.
  const basic = useMyGameProfileQuery(filters, profileReady, scope);
  const compare =
    profileReady &&
    active &&
    !accessDenied(basic.error) &&
    !basic.isPlaceholderData &&
    basic.data?.status === "ready";
  const plus = useMyGameProfileQuery(
    { ...filters, includeInsights: "true" },
    compare && !basic.isFetching,
    scope,
  );
  const denied = accessDenied(plus.error);
  const useComparison = compare && !plus.isPlaceholderData && (plus.isSuccess || denied);
  const insights =
    useComparison && plus.isSuccess && plus.data.status === "ready"
      ? plus.data.insights
      : undefined;
  const profileQuery = useComparison ? plus : basic;
  return {
    profileQuery,
    data: profileReady && !accessDenied(profileQuery.error) ? profileQuery.data : undefined,
    insights,
    comparisonFailure: compare && plus.isError && !denied ? plus : null,
  };
}

export function recentMatchListSummary(
  list: GetMyRecentMatchesResponse | undefined,
  providerKey: GameDataProviderKeyQuery,
  externalMatchId: string,
): PlayerRecentProviderMatchDto | undefined {
  if (list?.status !== "ready") return undefined;
  return list.matches.find(
    (row) =>
      row.match.provider.key === providerKey &&
      row.match.provider.externalMatchId === externalMatchId,
  );
}

export function myRecentMatchQueryOptions(input: GetMyRecentMatchBrowserInput, scope?: string) {
  return queryOptions({
    queryKey: scopedKey(queryKeys.gameData.meRecentMatch(input), scope),
    queryFn: ({ signal }) => statisticsBrowserClient.getMyRecentMatch(input, { signal }),
    staleTime: RECENT_MATCH_DETAIL_STALE_TIME_MS,
    retry: false,
  });
}

export function useMyRecentMatchQuery(
  input: GetMyRecentMatchBrowserInput,
  enabled = true,
  scope?: string,
) {
  return useQuery({
    ...myRecentMatchQueryOptions(input, scope),
    enabled,
  });
}
