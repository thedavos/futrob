import { hashKey, type QueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";

/**
 * Invalidates every list of the organization's competitions: the enriched list (and its
 * `include` variants) and the shell selector's basic portfolio. While the enriched list is
 * mounted its refetch also refreshes the selector, so the selector is only marked stale and
 * the organization's competitions are read once (#406).
 */
export async function invalidateOrganizationCompetitions(
  queryClient: QueryClient,
  organizationId: string,
): Promise<void> {
  const baseKey = queryKeys.competitions.byOrganization(organizationId);
  const selectorKey = queryKeys.competitions.byOrganizationSelector(organizationId);
  const selectorHash = hashKey(selectorKey);
  const enrichedActive =
    queryClient.getQueryCache().find({ queryKey: baseKey, exact: true })?.isActive() === true;
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: baseKey,
      predicate: (query) => hashKey(query.queryKey) !== selectorHash,
    }),
    queryClient.invalidateQueries({
      queryKey: selectorKey,
      exact: true,
      refetchType: enrichedActive ? "none" : "active",
    }),
  ]);
}
