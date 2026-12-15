import { queryOptions, useInfiniteQuery, useQuery, type InfiniteData } from "@tanstack/react-query";
import {
  getMyGameProfileQuerySchema,
  getMyMatchesQuerySchema,
  getMyStatisticsQuerySchema,
  type GetMyMatchesQuery,
  type GetMyRecentMatchesResponse,
  type GetMyPlayerProfileResponse,
  type GameDataProviderKeyQuery,
  type GetMyGameProfileQueryInput,
  type GetMyStatisticsQuery,
  type PlayerRecentProviderMatchDto,
} from "@futrob/api-contracts";
import { clientHttpErrorSchema } from "@/shared/infrastructure/http/client-http-error.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import {
  statisticsBrowserClient,
  type GetMyRecentMatchBrowserInput,
} from "@/modules/statistics/presentation/statistics-browser-client.ts";

const RECENT_MATCH_DETAIL_STALE_TIME_MS = 30_000;

export function useMyStatisticsQuery(filters: GetMyStatisticsQuery = {}) {
  const query = getMyStatisticsQuerySchema.parse(filters);
  return useQuery({
    queryKey: queryKeys.statistics.me(query),
    queryFn: () => statisticsBrowserClient.getMyStatistics(query),
  });
}

export function useMyMatchesQuery(filters: Partial<GetMyMatchesQuery> = {}) {
  const query = getMyMatchesQuerySchema.parse(filters);
  type Page = Awaited<ReturnType<typeof statisticsBrowserClient.getMyMatches>>;
  return useInfiniteQuery<
    Page,
    Error,
    InfiniteData<Page>,
    ReturnType<typeof queryKeys.statistics.meMatches>,
    string | undefined
  >({
    queryKey: queryKeys.statistics.meMatches(query),
    queryFn: ({ pageParam }) =>
      statisticsBrowserClient.getMyMatches({
        ...query,
        cursor: pageParam,
      }),
    initialPageParam: undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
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
    queryFn: () =>
      statisticsBrowserClient.getMyRecentMatches(externalClubId ? { externalClubId } : {}),
    enabled,
    retry: false,
  });
}

export function useMyGameProfileQuery(
  filters: GetMyGameProfileQueryInput = {},
  enabled = true,
  scope?: string,
) {
  const query = getMyGameProfileQuerySchema.parse(filters);
  return useQuery({
    queryKey: scopedKey(queryKeys.gameData.meGameProfile(query), scope),
    // The observer in My Stats is keyed by player, accounts and club. Only
    // period changes can reuse the previous non-empty sample.
    placeholderData:
      scope && enabled && query.externalClubId && query.from
        ? (previous) =>
            previous?.status === "ready" && previous.profile.sampleSize > 0 ? previous : undefined
        : undefined,
    queryFn: () => statisticsBrowserClient.getMyGameProfile(query),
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
    queryFn: () => statisticsBrowserClient.getMyRecentMatch(input),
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
