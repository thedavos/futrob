import type { PlaceholderDataFunction, QueryClient, QueryKey } from "@tanstack/react-query";
import { FutrobApiError } from "@futrob/sdk";
import { clientHttpErrorSchema } from "@/shared/infrastructure/http/client-http-error.ts";

/** Returns true for confirmed access/existence refusals (401, 403, 404). */
export function isHttpRefusalError(error: Error | null): boolean {
  if (!error) return false;
  if (error instanceof FutrobApiError) {
    return error.status === 401 || error.status === 403 || error.status === 404;
  }
  const parsed = clientHttpErrorSchema.safeParse(error);
  return (
    parsed.success &&
    (parsed.data.status === 401 || parsed.data.status === 403 || parsed.data.status === 404)
  );
}

/**
 * Purges sibling cached queries matching `prefix` when a read receives a 401/403/404 refusal,
 * leaving `currentKey` intact so its error state still renders while preventing any pre-refusal
 * rows from resurfacing via cache reuse or `placeholderData`.
 */
export function purgeSiblingScopeOnRefusal(
  queryClient: QueryClient,
  prefix: QueryKey,
  currentKeyHash: string,
): void {
  queryClient.removeQueries({
    queryKey: prefix,
    predicate: (query) => query.queryHash !== currentKeyHash,
  });
}

/**
 * Scope-safe `placeholderData` factory for TanStack Query.
 *
 * Keeps the previous query's rows dimmed (`isPlaceholderData`) only when:
 * 1. The previous query settled with `status === "success"` (never after an error / 403).
 * 2. When `queryClient` is supplied, the previous query is still present in the cache (so a
 *    refusal purge immediately prevents pre-403 rows from being resurrected by QueryObserver).
 * 3. The previous query's key matches the current session/organization/competition scope.
 * 4. Optional `allow` accepts the previous data (e.g., rejects stored refusals).
 */
export function scopedPlaceholderData<TData, TQueryKey extends QueryKey = QueryKey>(options: {
  readonly enabled?: boolean;
  readonly queryClient?: QueryClient;
  readonly isSameScope: (previousQueryKey: QueryKey) => boolean;
  readonly allow?: (previousData: TData) => boolean;
}): PlaceholderDataFunction<TData, Error, TData, TQueryKey> {
  return (previousData, previousQuery) => {
    if (options.enabled === false) return undefined;
    if (previousData === undefined || !previousQuery) return undefined;
    if (previousQuery.state.status !== "success") return undefined;
    if (options.queryClient) {
      const live = options.queryClient
        .getQueryCache()
        .find({ queryKey: previousQuery.queryKey, exact: true });
      if (!live || live.state.status !== "success") {
        return undefined;
      }
    }
    if (!options.isSameScope(previousQuery.queryKey)) return undefined;
    if (options.allow && !options.allow(previousData)) return undefined;
    return previousData;
  };
}
