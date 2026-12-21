import { useContext } from "react";
import { queryOptions, useQueries, useQuery, type QueryClient } from "@tanstack/react-query";
import type {
  CompetitionTeamManagementDetailResponse,
  GetCompetitionRankingsResponse,
} from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { STATISTICS_PERMISSION } from "@futrob/statistics";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { DEFAULT_QUERY_STALE_TIME_MS } from "@/shared/presentation/query/create-query-client.ts";
import {
  hasAuthorizedCompetitionPreloadScope,
  settledPreloadActorId,
} from "@/shared/presentation/query/preload-guard.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { SessionActorContext } from "@/shared/presentation/query/session-actor.ts";
import { readKeepingRefusal, refusalLabel } from "@/shared/presentation/query/stored-refusal.ts";
import { effectiveAccessQueryOptions } from "@/shared/presentation/query/use-effective-permissions.ts";
import { teamsBrowserClient } from "@/modules/teams/presentation/teams-browser-client.ts";
import {
  rankingNamesFromTeams,
  rankingNamesRestriction,
  type RankingNamesState,
} from "./competition-rankings-view.ts";

export const competitionRankingsQueryKey = (organizationId: string, competitionId: string) =>
  [...queryKeys.statistics.all, "competition-rankings", organizationId, competitionId] as const;

export const competitionRankingsQueryKeyForActor = (
  organizationId: string,
  competitionId: string,
  actorId: string | null,
) => [...competitionRankingsQueryKey(organizationId, competitionId), actorId] as const;

const rankingRosterQueryKey = (organizationId: string, competitionId: string, teamId: string) =>
  [...competitionRankingsQueryKey(organizationId, competitionId), "roster", teamId] as const;

/**
 * A refusal is stored as the query's data, not thrown: TanStack Query keeps the last
 * successful data through later errors, so a thrown 403 followed by a 500 would bring
 * back rankings the actor was already denied.
 */
export type RankingsRead =
  | { readonly kind: "loaded"; readonly data: GetCompetitionRankingsResponse }
  | { readonly kind: "refused"; readonly reason: "forbidden" | "not_found" };

export async function readCompetitionRankings(
  organizationId: string,
  competitionId: string,
  signal?: AbortSignal,
): Promise<RankingsRead> {
  const readResult = await readKeepingRefusal(
    () =>
      browserSdkClient().statistics.getCompetitionRankings(
        { organizationId, competitionId },
        { signal },
      ),
    (error) => (error instanceof FutrobApiError ? error.status : undefined),
  );
  if (readResult.outcome === "refused") {
    return { kind: "refused", reason: refusalLabel(readResult.status) };
  }
  return { kind: "loaded", data: readResult.value };
}

/** Shared by `CompetitionRankingsRoute` and the route loader so preloads hit the same entry. */
export function competitionRankingsQueryOptions(
  organizationId: string,
  competitionId: string,
  actorId: string | null,
) {
  return queryOptions({
    queryKey: competitionRankingsQueryKeyForActor(organizationId, competitionId, actorId),
    queryFn: ({ signal }) => readCompetitionRankings(organizationId, competitionId, signal),
    staleTime: (query) => (query.state.data?.kind === "refused" ? 0 : DEFAULT_QUERY_STALE_TIME_MS),
  });
}

const RANKINGS_PRELOAD_PERMISSIONS = [STATISTICS_PERMISSION.read] as const;

/** Non-blocking route preload guarded by settled session, `_app` gates, and cached scope access. */
export function preloadCompetitionRankings(
  client: QueryClient,
  params: { readonly orgId: string; readonly competitionId: string },
): void {
  const actorId = settledPreloadActorId(client);
  if (!actorId) return;
  if (
    !hasAuthorizedCompetitionPreloadScope(client, {
      actorId,
      organizationId: params.orgId,
      competitionId: params.competitionId,
      permission: STATISTICS_PERMISSION.read,
    })
  ) {
    return;
  }
  void client.prefetchQuery(
    effectiveAccessQueryOptions(
      { organizationId: params.orgId, competitionId: params.competitionId },
      RANKINGS_PRELOAD_PERMISSIONS,
    ),
  );
  void client.prefetchQuery(
    competitionRankingsQueryOptions(params.orgId, params.competitionId, actorId),
  );
}

export function useCompetitionRankingsQuery(
  organizationId: string,
  competitionId: string,
  enabled: boolean,
) {
  const actorId = useContext(SessionActorContext);
  return useQuery({
    ...competitionRankingsQueryOptions(organizationId, competitionId, actorId),
    enabled,
  });
}

/** Same rule as the rankings: a roster refusal replaces any names cached before it. */
type RosterRead =
  | { readonly kind: "loaded"; readonly detail: CompetitionTeamManagementDetailResponse }
  | { readonly kind: "refused" };

async function readRoster(
  organizationId: string,
  competitionId: string,
  teamId: string,
): Promise<RosterRead> {
  // A Team that left the competition or is out of the actor's scope keeps its rows unnamed.
  const readResult = await readKeepingRefusal(
    () => teamsBrowserClient.getCompetitionTeamManagement(organizationId, competitionId, teamId),
    (error) => (error instanceof FutrobApiError ? error.status : undefined),
  );
  if (readResult.outcome === "refused") return { kind: "refused" };
  return { kind: "loaded", detail: readResult.value };
}

/**
 * Resolves player and Team names through each Team's roster read.
 * Ranking rows only carry ids; names are never inferred from them. The roster endpoint
 * authorizes every Team on its own, so each row's Team is read and a refusal only hides
 * that Team's names. Each read settles on its own too: a Team whose roster is still pending
 * (it just joined the ranking, or its cached read is gone) keeps only its own rows loading.
 */
export function useRankingNames(
  organizationId: string,
  competitionId: string,
  teamIds: readonly string[],
  enabled: boolean,
): RankingNamesState {
  const uniqueTeamIds = [...new Set(teamIds)];
  const results = useQueries({
    queries: uniqueTeamIds.map((teamId) => ({
      queryKey: rankingRosterQueryKey(organizationId, competitionId, teamId),
      queryFn: () => readRoster(organizationId, competitionId, teamId),
      enabled,
    })),
  });
  const reads = results.map((result, index) => ({ teamId: uniqueTeamIds[index]!, result }));
  const pendingTeams = new Set(
    reads.flatMap(({ teamId, result }) => (result.isPending ? [teamId] : [])),
  );
  const names = rankingNamesFromTeams(
    reads.flatMap(({ teamId, result }) =>
      // Only the requested Team's roster in this competition may name its rows.
      result.data?.kind === "loaded" &&
      result.data.detail.team.id === teamId &&
      result.data.detail.entry.competitionId === competitionId
        ? [result.data.detail]
        : [],
    ),
  );
  const restricted = rankingNamesRestriction(
    results.filter((result) => result.data?.kind === "refused").length,
    results.length,
  );
  const failed = results.filter((result) => result.isError);
  if (failed.length > 0) {
    return {
      status: "failed",
      names,
      restricted,
      pendingTeams,
      retry: () => {
        for (const result of failed) void result.refetch();
      },
    };
  }
  if (pendingTeams.size > 0) return { status: "loading", names, restricted, pendingTeams };
  return { status: "ready", names, restricted };
}
