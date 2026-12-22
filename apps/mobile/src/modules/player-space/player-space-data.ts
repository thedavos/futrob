import { DEFAULT_GAME_EDITION } from "@futrob/api-contracts";
import { useCallback, useMemo } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import { useExternalSync } from "@futrob/ui/hooks/use-external-sync";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import type {
  AssociateMyPlayerExternalClubRequest,
  PlayerGameAccountInputDto,
} from "@futrob/api-contracts";
import { FutrobApiError, resolvePersonalExternalClubId } from "@futrob/sdk";
import { getFutrobClient } from "@/modules/api/futrob-client";
import type { SessionGeneration } from "@/modules/identity/session-store";
import { onProductUnauthorized } from "@/modules/identity/session-lifecycle";
import {
  rememberPersonalClub,
  useRememberedPersonalClub,
} from "@/modules/navigation/personal-club";
import { SEMI_STATIC_STALE_TIME_MS } from "@/modules/query/create-query-client";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { useRefreshStaleOnReturn } from "@/modules/query/use-refresh-stale-on-return";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";

/** A 401 ends the session here, as every other mobile read does; the caller still sees it. */
async function guarded<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof FutrobApiError && error.status === 401) {
      await onProductUnauthorized(() => undefined);
    }
    throw error;
  }
}

export function isUnauthorized(error: Error | null): boolean {
  return error instanceof FutrobApiError && error.status === 401;
}

export function isNotFound(error: Error | null): boolean {
  return error instanceof FutrobApiError && error.status === 404;
}

export function usePlayerProfile() {
  const generation = useSessionGeneration();
  return useQuery({
    queryKey: mobileQueryKeys.playerProfile(generation),
    queryFn: ({ signal }) => guarded(() => getFutrobClient().players.getProfile({ signal })),
    staleTime: SEMI_STATIC_STALE_TIME_MS,
    retry: false,
  });
}

/**
 * The personal space's club: the one this session chose, if still associated, else the first
 * association (as web). `undefined` until the profile loads, or when there is no club.
 */
export function usePersonalClub() {
  const profile = usePlayerProfile();
  const remembered = useRememberedPersonalClub();
  const clubs = profile.data?.externalClubs ?? [];
  const clubId = resolvePersonalExternalClubId(
    remembered,
    clubs.map((club) => club.externalClubId),
  );
  return { profile, clubs, clubId, club: clubs.find((club) => club.externalClubId === clubId) };
}

export function useRecentMatches(externalClubId: string | undefined) {
  const generation = useSessionGeneration();
  return useQuery({
    queryKey: mobileQueryKeys.playerSpace(generation, "recent-matches", externalClubId),
    queryFn: ({ signal }) =>
      guarded(() =>
        getFutrobClient().statistics.getMyRecentMatches({ externalClubId }, { signal }),
      ),
    enabled: externalClubId !== undefined,
    retry: false,
  });
}

export function useRecentMatch(
  input: {
    providerKey: "ea-clubs" | "manual" | "screenshot-ocr";
    externalMatchId: string;
    externalClubId: string | undefined;
  },
  enabled: boolean,
) {
  const generation = useSessionGeneration();
  return useQuery({
    queryKey: mobileQueryKeys.playerSpace(
      generation,
      "recent-match",
      input.providerKey,
      input.externalMatchId,
      input.externalClubId,
    ),
    queryFn: ({ signal }) =>
      guarded(() => getFutrobClient().statistics.getMyRecentMatch(input, { signal })),
    enabled,
    retry: false,
  });
}

/** Recheck access without repeatedly fetching EA match data. */
export function usePlayerPlusAccess(enabled: boolean) {
  const generation = useSessionGeneration();
  const plan = useQuery({
    queryKey: mobileQueryKeys.playerSpace(generation, "player-plan"),
    queryFn: ({ signal }) => guarded(() => getFutrobClient().billing.getPlayerPlan({ signal })),
    enabled,
    retry: false,
    refetchInterval: 30_000,
  });
  const { refetch } = plan;
  const refresh = useCallback(() => {
    if (enabled) void refetch({ cancelRefetch: false });
  }, [enabled, refetch]);
  useFocusEffect(refresh);
  useExternalSync(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => subscription.remove();
  }, [refresh]);
  return plan.isSuccess && plan.data.active;
}

function accessDenied(error: Error | null) {
  return error instanceof FutrobApiError && (error.status === 401 || error.status === 403);
}

export function useGameProfile(externalClubId: string | undefined, active: boolean) {
  // Always resolve the selected club's own profile before requesting the optional comparison.
  const basic = useProfileQuery(externalClubId, false, true);
  const compare = active && !accessDenied(basic.error) && basic.data?.status === "ready";
  const plus = useProfileQuery(externalClubId, true, compare && !basic.isFetching);
  const denied = accessDenied(plus.error);
  const comparisonFailure = compare && plus.isError && !denied ? plus : null;
  const profile = compare && (plus.isSuccess || denied) ? plus : basic;
  const refreshFailure =
    profile.isRefetchError && !accessDenied(profile.error) && profile.data.status === "ready"
      ? profile
      : null;
  return { profile, comparisonFailure, refreshFailure };
}

function useProfileQuery(
  externalClubId: string | undefined,
  includeInsights: boolean,
  enabled: boolean,
) {
  const generation = useSessionGeneration();
  return useQuery({
    // A grant must not reuse a fresh free response that has no comparison.
    queryKey: mobileQueryKeys.playerSpace(
      generation,
      "game-profile",
      externalClubId,
      includeInsights ? "plus" : "free",
    ),
    queryFn: ({ signal }) =>
      guarded(() =>
        getFutrobClient().statistics.getMyGameProfile(
          includeInsights ? { externalClubId, includeInsights: "true" } : { externalClubId },
          { signal },
        ),
      ),
    enabled: externalClubId !== undefined && enabled,
    retry: false,
  });
}

export function useMyCompetitions() {
  const generation = useSessionGeneration();
  return useQuery({
    queryKey: mobileQueryKeys.playerSpace(generation, "my-competitions"),
    queryFn: ({ signal }) => guarded(() => getFutrobClient().competitions.listMine({ signal })),
    retry: false,
  });
}

export function useMyMemberships() {
  const generation = useSessionGeneration();
  return useQuery({
    queryKey: mobileQueryKeys.playerSpace(generation, "memberships"),
    queryFn: ({ signal }) => guarded(() => getFutrobClient().organizations.listMine({ signal })),
    retry: false,
  });
}

/** Explore pages are cursor-addressed; the first page has no cursor. */
const FIRST_EXPLORE_PAGE: string | undefined = undefined;

export function useExploreCompetitions(query: string) {
  const generation = useSessionGeneration();
  useRefreshStaleOnReturn(
    useMemo(() => mobileQueryKeys.playerSpace(generation, "explore"), [generation]),
  );
  return useInfiniteQuery({
    queryKey: mobileQueryKeys.playerSpace(generation, "explore", query),
    queryFn: ({ signal, pageParam }) =>
      guarded(() =>
        getFutrobClient().competitions.explore(
          { q: query || undefined, cursor: pageParam, limit: 24 },
          { signal },
        ),
      ),
    initialPageParam: FIRST_EXPLORE_PAGE,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    staleTime: SEMI_STATIC_STALE_TIME_MS,
    retry: false,
  });
}

export function useExploreCompetition(competitionId: string) {
  const generation = useSessionGeneration();
  useRefreshStaleOnReturn(
    useMemo(
      () => mobileQueryKeys.playerSpace(generation, "explore-competition", competitionId),
      [generation, competitionId],
    ),
  );
  return useQuery({
    queryKey: mobileQueryKeys.playerSpace(generation, "explore-competition", competitionId),
    queryFn: ({ signal }) =>
      guarded(() => getFutrobClient().competitions.getExplore(competitionId, { signal })),
    staleTime: SEMI_STATIC_STALE_TIME_MS,
    retry: false,
  });
}

export function useClubSearch(search: { query: string; platform: string } | null) {
  const generation = useSessionGeneration();
  return useQuery({
    queryKey: mobileQueryKeys.playerSpace(
      generation,
      "club-search",
      search?.query,
      search?.platform,
    ),
    queryFn: ({ signal }) =>
      guarded(() =>
        getFutrobClient().gameData.clubs.search(
          { query: search!.query, platform: search!.platform, gameEdition: DEFAULT_GAME_EDITION },
          { signal },
        ),
      ),
    enabled: search !== null && search.query.length > 0,
    staleTime: SEMI_STATIC_STALE_TIME_MS,
    retry: false,
  });
}

/** Game data changed: every view built from the profile reads it again. */
function invalidateGameData(client: QueryClient, generation: SessionGeneration) {
  return Promise.all([
    client.invalidateQueries({ queryKey: mobileQueryKeys.playerProfile(generation) }),
    client.invalidateQueries({ queryKey: mobileQueryKeys.workspaceOptions(generation) }),
    client.invalidateQueries({ queryKey: mobileQueryKeys.playerHomeAll(generation) }),
    client.invalidateQueries({ queryKey: mobileQueryKeys.playerSpace(generation) }),
  ]);
}

export function useSaveGameAccount() {
  const generation = useSessionGeneration();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      accountId,
      input,
    }: {
      accountId: string | undefined;
      input: PlayerGameAccountInputDto;
    }) =>
      guarded(() =>
        accountId === undefined
          ? getFutrobClient().players.addGameAccount(input)
          : getFutrobClient().players.updateGameAccount(accountId, {
              identifier: input.identifier,
              platform: input.platform,
              gameEdition: input.gameEdition,
            }),
      ),
    onSuccess: () => invalidateGameData(client, generation),
  });
}

export function useAssociateClub() {
  const generation = useSessionGeneration();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: AssociateMyPlayerExternalClubRequest) =>
      guarded(() => getFutrobClient().players.associateExternalClub(input)),
    onSuccess: async (result) => {
      rememberPersonalClub(result.externalClub.externalClubId);
      await invalidateGameData(client, generation);
    },
  });
}
