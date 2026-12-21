import { FutrobApiError } from "@futrob/sdk";
import {
  infiniteQueryOptions,
  useInfiniteQuery,
  useQuery,
  type InfiniteData,
} from "@tanstack/react-query";
import type { ActivityEntryDto, ListActivitiesResponse } from "@futrob/api-contracts";
import type { ConnectionRead } from "@/shared/presentation/connection/connection-scope.tsx";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { activityBrowserClient } from "./activity-browser-client.ts";
import {
  ACTIVITY_FEED_PAGE_SIZE,
  RECENT_ACTIVITY_LIMIT,
  PENDING_ACTIVITY_LIMIT,
  type PendingActivitySource,
  type ActivityFeedSource,
} from "./activity-sources.ts";

const openActions = { status: "open", requiresAction: true } as const;

function feedFilters(source: ActivityFeedSource, onlyPending: boolean) {
  const filters = onlyPending ? openActions : {};
  return source.kind === "organization" && source.competitionId !== undefined
    ? { ...filters, competitionId: source.competitionId }
    : filters;
}

function feedKey(source: ActivityFeedSource, filters: ReturnType<typeof feedFilters>) {
  return source.kind === "organization"
    ? queryKeys.activities.organizationFeed(source.organizationId, filters)
    : queryKeys.activities.mineFeed(filters);
}

export function useRecentActivityQuery(source: ActivityFeedSource) {
  const query = { ...feedFilters(source, false), limit: RECENT_ACTIVITY_LIMIT };
  return useQuery({
    queryKey:
      source.kind === "organization"
        ? queryKeys.activities.organization(source.organizationId, query)
        : queryKeys.activities.mine(query),
    queryFn: () =>
      source.kind === "organization"
        ? activityBrowserClient.listForOrganization(source.organizationId, query)
        : activityBrowserClient.listMine(query),
    retry: false,
  });
}

export function activityFeedOptions(source: ActivityFeedSource, onlyPending: boolean) {
  const filters = feedFilters(source, onlyPending);
  return infiniteQueryOptions<
    ListActivitiesResponse,
    Error,
    InfiniteData<ListActivitiesResponse>,
    ReturnType<typeof feedKey>,
    string | undefined
  >({
    queryKey: feedKey(source, filters),
    queryFn: ({ pageParam }) => {
      const query = { ...filters, limit: ACTIVITY_FEED_PAGE_SIZE, cursor: pageParam };
      return source.kind === "organization"
        ? activityBrowserClient.listForOrganization(source.organizationId, query)
        : activityBrowserClient.listMine(query);
    },
    initialPageParam: undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: false,
  });
}

export function useActivityFeedQuery(
  source: ActivityFeedSource,
  onlyPending = false,
  enabled = true,
) {
  return useInfiniteQuery({ ...activityFeedOptions(source, onlyPending), enabled });
}

/**
 * Open rows that need the viewer to act, for the sidebar of the active space. The space is
 * sent to the server so it narrows the rows before the page limit, never after.
 */
export function usePendingActivitiesQuery(source: PendingActivitySource) {
  const pending = { ...openActions, limit: PENDING_ACTIVITY_LIMIT } as const;
  const scope = { competitionId: source.competitionId };
  return useQuery({
    queryKey:
      source.kind === "organization"
        ? queryKeys.activities.organization(source.organizationId, { ...pending, ...scope })
        : queryKeys.activities.mine({
            ...pending,
            ...scope,
            organizationId: source.organizationId,
          }),
    queryFn: () =>
      source.kind === "organization"
        ? activityBrowserClient.listForOrganization(source.organizationId, {
            ...pending,
            ...scope,
          })
        : activityBrowserClient.listMine({
            ...pending,
            ...scope,
            organizationId: source.organizationId,
          }),
    staleTime: 30_000,
  });
}

export type ActivityFeedState =
  | { readonly status: "pending" }
  | { readonly status: "forbidden" }
  | { readonly status: "error"; readonly retry: () => void }
  | {
      readonly status: "success";
      readonly updatedAt?: number;
      readonly fetching?: boolean;
      readonly activities: readonly ActivityEntryDto[];
      readonly hasMore: boolean;
      readonly hasLoadedMore?: boolean;
      readonly loadingMore: boolean;
      readonly retryRefresh?: () => void;
      readonly retry?: () => void;
      readonly loadMore: () => void;
    };

/** Keep pagination errors with their cursor at the bottom of the timeline. */
export function activityConnectionRead(
  state: ActivityFeedState,
  message: string,
): ConnectionRead | undefined {
  switch (state.status) {
    case "success":
      return {
        updatedAt: state.updatedAt,
        fetching: state.fetching,
        failure: state.retryRefresh ? { retry: state.retryRefresh } : undefined,
      };
    case "pending":
      return { fetching: true };
    case "error":
      return { failure: { message, retry: state.retry } };
    case "forbidden":
      return undefined;
  }
}

export function useActivityFeedState(
  source: ActivityFeedSource,
  onlyPending: boolean,
  enabled = true,
): ActivityFeedState {
  const query = useActivityFeedQuery(source, onlyPending, enabled);
  if (query.isPending) {
    return { status: "pending" };
  }
  if (query.error instanceof FutrobApiError && [401, 403].includes(query.error.status)) {
    return { status: "forbidden" };
  }
  if (!query.data) {
    return { status: "error", retry: () => void query.refetch() };
  }
  return {
    status: "success",
    updatedAt: query.dataUpdatedAt,
    fetching: query.isFetching,
    retryRefresh: query.isRefetchError ? () => void query.refetch() : undefined,
    retry: query.isFetchNextPageError ? () => void query.fetchNextPage() : undefined,
    activities: query.data.pages.flatMap((page) => page.activities),
    hasMore: query.hasNextPage,
    hasLoadedMore: query.data.pages.length > 1,
    loadingMore: query.isFetchingNextPage,
    loadMore: () => void query.fetchNextPage(),
  };
}
