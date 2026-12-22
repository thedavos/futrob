import { useContext } from "react";
import {
  hashKey,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import {
  exploreCompetitionsQuerySchema,
  type ApplyToCompetitionRequest,
  type ExploreCompetitionsQueryInput,
} from "@futrob/api-contracts";
import { SEMI_STATIC_STALE_TIME_MS } from "@/shared/presentation/query/create-query-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import {
  isHttpRefusalError,
  purgeSiblingScopeOnRefusal,
  scopedPlaceholderData,
} from "@/shared/presentation/query/scoped-placeholder-data.ts";
import { SessionActorContext } from "@/shared/presentation/query/session-actor.ts";
import {
  applyToCompetition,
  exploreCompetitions,
  getExploreCompetition,
  getMyCompetitionApplication,
  listOpenCompetitions,
  type OpenCompetitionsFilters,
} from "./competitions-browser-client.ts";

export function useExploreCompetitionsInfiniteQuery(query: ExploreCompetitionsQueryInput = {}) {
  const actorId = useContext(SessionActorContext);
  const queryClient = useQueryClient();
  const parsed = exploreCompetitionsQuerySchema.parse(query);
  const queryKey = [...queryKeys.competitions.explore(parsed), actorId] as const;
  type Page = Awaited<ReturnType<typeof exploreCompetitions>>;
  type Pages = InfiniteData<Page, string | undefined>;
  return useInfiniteQuery<Page, Error, Pages, typeof queryKey, string | undefined>({
    queryKey,
    queryFn: async ({ pageParam, signal }) => {
      try {
        return await exploreCompetitions({ ...parsed, cursor: pageParam }, { signal });
      } catch (error) {
        if (error instanceof Error && isHttpRefusalError(error)) {
          purgeSiblingScopeOnRefusal(
            queryClient,
            [...queryKeys.competitions.all, "explore"],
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
    staleTime: SEMI_STATIC_STALE_TIME_MS,
    placeholderData: scopedPlaceholderData<Pages, typeof queryKey>({
      queryClient,
      isSameScope: (previousKey) =>
        previousKey[0] === "competitions" &&
        previousKey[1] === "explore" &&
        previousKey[3] === actorId,
    }),
  });
}

export function useExploreCompetitionQuery(competitionId: string) {
  return useQuery({
    queryKey: queryKeys.competitions.exploreDetail(competitionId),
    queryFn: ({ signal }) => getExploreCompetition(competitionId, { signal }),
    staleTime: SEMI_STATIC_STALE_TIME_MS,
    enabled: competitionId.length > 0,
  });
}

export function useMyCompetitionApplicationQuery(competitionId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.competitions.exploreApplication(competitionId),
    queryFn: ({ signal }) => getMyCompetitionApplication(competitionId, { signal }),
    enabled: enabled && competitionId.length > 0,
  });
}

export function useApplyToCompetitionMutation(competitionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ApplyToCompetitionRequest) => applyToCompetition(competitionId, input),
    onSuccess: async (application) => {
      queryClient.setQueryData(queryKeys.competitions.exploreApplication(competitionId), {
        application,
      });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.competitions.exploreDetail(competitionId),
      });
    },
  });
}

/** Open, listed competitions for the signed-out landing, optionally on one platform. */
export function useOpenCompetitionsQuery(
  filters: OpenCompetitionsFilters,
  options?: { readonly enabled?: boolean },
) {
  const q = filters.q.trim();
  return useQuery({
    queryKey: queryKeys.competitions.exploreOpen(q, filters.platform),
    queryFn: ({ signal }) => listOpenCompetitions({ q, platform: filters.platform }, { signal }),
    staleTime: SEMI_STATIC_STALE_TIME_MS,
    enabled: options?.enabled ?? true,
  });
}
