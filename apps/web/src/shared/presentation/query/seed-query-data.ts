import {
  hashKey,
  type QueryClient,
  type QueryKey,
  type SetDataOptions,
} from "@tanstack/react-query";

/**
 * For a read that fills other queries' caches, such as `/me/bootstrap`. Call before the request;
 * the returned function writes a query only if nothing changed or invalidated it meanwhile, since
 * the answer may predate that change.
 */
export function seedUnchangedQueries(
  client: QueryClient,
): <T>(queryKey: QueryKey, data: T, options?: SetDataOptions) => void {
  const before = new Map(
    client
      .getQueryCache()
      .getAll()
      .map((query) => [query.queryHash, query.state]),
  );
  return (queryKey, data, options) => {
    const then = before.get(hashKey(queryKey));
    const now = client.getQueryState(queryKey);
    const written = now !== undefined && now.dataUpdateCount !== (then?.dataUpdateCount ?? 0);
    const invalidated = now?.isInvalidated === true && then?.isInvalidated !== true;
    if (!written && !invalidated) client.setQueryData(queryKey, data, options);
  };
}
