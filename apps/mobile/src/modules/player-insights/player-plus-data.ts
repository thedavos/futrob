import { useCallback, useMemo } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";
import { useExternalSync } from "@futrob/ui/hooks/use-external-sync";
import {
  useQuery,
  useQueryClient,
  type QueryClient,
  type QueryFilters,
} from "@tanstack/react-query";
import type { GetMyPlayerProfileResponse, PlayerPlan } from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { getFutrobClient } from "@/modules/api/futrob-client";
import type { SessionGeneration } from "@/modules/identity/session-store";
import type { PlayerHomeSnapshot } from "@/modules/player-home/player-home-model";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { useRefreshStaleOnReturn } from "@/modules/query/use-refresh-stale-on-return";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";
import type { InsightsPeriod } from "./insights-period";

/** Whose analysis it is: one actor, with the accounts linked now, in one club. */
export interface PlayerPlusScope {
  readonly id: string;
  readonly externalClubId: string;
}

export function playerPlusScope(
  profile: GetMyPlayerProfileResponse | undefined,
  externalClubId: string | undefined,
): PlayerPlusScope | undefined {
  if (!profile || externalClubId === undefined) return undefined;
  const accounts = profile.gameAccounts.map((account) => [
    account.id,
    account.identifier,
    account.platform,
    account.gameEdition,
    account.providerExternalPlayerId,
  ]);
  return {
    id: JSON.stringify([profile.profile?.id ?? null, accounts, externalClubId]),
    externalClubId,
  };
}

export const playerPlanKey = (generation: SessionGeneration) =>
  mobileQueryKeys.playerSpace(generation, "player-plan");

/**
 * Whether this actor has Player Plus now, by subscription or organizer benefit. It is rechecked
 * without repeatedly fetching EA match data. Losing access, or moving to another account or
 * club, drops the protected answers that no longer apply.
 */
export function usePlayerPlusAccess(scope: PlayerPlusScope | undefined, accountOnly = false) {
  const generation = useSessionGeneration();
  const client = useQueryClient();
  const enabled = scope !== undefined || accountOnly;
  const plan = useQuery({
    queryKey: playerPlanKey(generation),
    queryFn: ({ signal }) => getFutrobClient().billing.getPlayerPlan({ signal }),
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

  // The mounted analyses follow the matches played while the player was away.
  useRefreshStaleOnReturn(useMemo(() => mobileQueryKeys.playerPlus(generation), [generation]));

  const active = enabled && plan.isSuccess && plan.data.active;
  const allowedScopeId = active ? scope?.id : undefined;
  useExternalSync(() => {
    const prefix = mobileQueryKeys.playerPlus(generation);
    const filters: QueryFilters = {
      queryKey: prefix,
      predicate: ({ queryKey }) =>
        allowedScopeId === undefined || queryKey[prefix.length] !== allowedScopeId,
    };
    void client.cancelQueries(filters);
    client.removeQueries(filters);
  }, [client, generation, allowedScopeId]);
  return {
    active,
    personal: active && plan.data?.personal,
    pausedStore: enabled && plan.isSuccess && plan.data.pausedStore,
    free: enabled && plan.isSuccess && !plan.data.active,
  };
}

export function isClubUnavailable(error: Error | null) {
  if (!(error instanceof FutrobApiError)) return false;
  if (error.status === 403) return true;
  // A removed association also fails validation on the free game profile.
  const issues = error.details?.issues;
  return (
    error.status === 400 &&
    error.code === "api.validation_error" &&
    Array.isArray(issues) &&
    issues.some(
      (issue) =>
        issue?.code === "custom" && Array.isArray(issue.path) && issue.path[0] === "externalClubId",
    )
  );
}

export function isDenied(error: Error | null) {
  return (error instanceof FutrobApiError && error.status === 401) || isClubUnavailable(error);
}

export function isNotInPlan(error: Error | null) {
  return error instanceof FutrobApiError && error.status === 402;
}

/**
 * The API refused the analysis after the last plan read said it was included. The API wins: the
 * screen goes back to the free statistics at once, and the next plan read can grant it again.
 */
function markAccessLost(client: QueryClient, generation: SessionGeneration) {
  client.setQueryData<PlayerPlan>(
    playerPlanKey(generation),
    (plan) => plan && { ...plan, active: false },
  );
}

async function premium<T>(
  client: QueryClient,
  generation: SessionGeneration,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof Error && isNotInPlan(error)) markAccessLost(client, generation);
    throw error;
  }
}

/** Free profile plus, with access, the five-against-five comparison. */
export function useGameProfile(
  scope: PlayerPlusScope | undefined,
  period: InsightsPeriod | undefined,
  active: boolean,
) {
  const generation = useSessionGeneration();
  const client = useQueryClient();
  const externalClubId = scope?.externalClubId;
  // Always resolve the selected club's own profile before requesting the optional comparison.
  const basic = useQuery({
    queryKey: mobileQueryKeys.playerSpace(
      generation,
      "game-profile",
      externalClubId,
      "free",
      ...(period ? [period.from, period.to] : []),
    ),
    queryFn: ({ signal }) =>
      getFutrobClient().statistics.getMyGameProfile({ externalClubId, ...period }, { signal }),
    enabled: scope !== undefined,
    retry: false,
  });
  const compare = active && !isDenied(basic.error) && basic.data?.status === "ready";
  const plus = useQuery({
    queryKey: mobileQueryKeys.playerPlus(
      generation,
      scope?.id,
      "game-profile",
      period?.from,
      period?.to,
    ),
    queryFn: ({ signal }) =>
      premium(client, generation, async () => {
        const result = await getFutrobClient().statistics.getMyGameProfile(
          { externalClubId, ...period, includeInsights: "true" },
          { signal },
        );
        // Without access this endpoint answers the free profile instead of a 402.
        if (result.status === "ready" && !result.insights) markAccessLost(client, generation);
        return result;
      }),
    enabled: compare && !basic.isFetching,
    retry: false,
  });
  const denied = isDenied(plus.error);
  const comparisonFailure =
    compare && plus.isError && !denied && !isNotInPlan(plus.error) ? plus : null;
  const profile = compare && (plus.isSuccess || denied) ? plus : basic;
  const refreshFailure =
    profile.isRefetchError && !isDenied(profile.error) && profile.data.status === "ready"
      ? profile
      : null;

  // While the recent profile loads, only borrow the dates from this account's Home
  // snapshot. Its statistics and access are never substituted for the new response.
  const home =
    scope && !period && profile.isLoading
      ? client.getQueryData<PlayerHomeSnapshot>(
          mobileQueryKeys.playerHome(generation, externalClubId),
        )
      : undefined;
  const homeEvolution =
    home?.gameProfile.kind === "ready" &&
    home.gameProfile.data.status === "ready" &&
    home.profile.kind === "ready" &&
    playerPlusScope(home.profile.data, externalClubId)?.id === scope?.id
      ? home.gameProfile.data.profile.evolution
      : undefined;
  const recentEvolution =
    profile.data?.status === "ready" ? profile.data.profile.evolution : homeEvolution;
  return { profile, comparisonFailure, refreshFailure, recentEvolution };
}

/** Report, findings, chemistry, streaks and consistency. Mount it only with access. */
export function useMyPlayerInsights(scope: PlayerPlusScope, period: InsightsPeriod | undefined) {
  const generation = useSessionGeneration();
  const client = useQueryClient();
  return useQuery({
    queryKey: mobileQueryKeys.playerPlus(
      generation,
      scope.id,
      "insights",
      period?.from,
      period?.to,
    ),
    queryFn: ({ signal }) =>
      premium(client, generation, () =>
        getFutrobClient().statistics.getMyPlayerInsights(
          { externalClubId: scope.externalClubId, ...period },
          { signal },
        ),
      ),
    retry: false,
  });
}

export function useMyTeammateComparison(
  scope: PlayerPlusScope,
  period: InsightsPeriod | undefined,
  teammateId: string,
) {
  const generation = useSessionGeneration();
  const client = useQueryClient();
  return useQuery({
    queryKey: mobileQueryKeys.playerPlus(
      generation,
      scope.id,
      "teammate",
      period?.from,
      period?.to,
      teammateId,
    ),
    queryFn: ({ signal }) =>
      premium(client, generation, () =>
        getFutrobClient().statistics.getMyTeammateComparison(
          { teammateId, externalClubId: scope.externalClubId, ...period },
          { signal },
        ),
      ),
    retry: false,
  });
}

export function useMyPlayerCard(scope: PlayerPlusScope, period: InsightsPeriod | undefined) {
  const generation = useSessionGeneration();
  const client = useQueryClient();
  return useQuery({
    queryKey: mobileQueryKeys.playerPlus(generation, scope.id, "card", period?.from, period?.to),
    queryFn: ({ signal }) =>
      premium(client, generation, () =>
        getFutrobClient().statistics.getMyPlayerCard(
          { externalClubId: scope.externalClubId, ...period },
          { signal },
        ),
      ),
    retry: false,
  });
}
