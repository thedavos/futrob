import { hashKey, type QueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";

/**
 * Invalidates every list of the organization's competitions: the enriched list (and its
 * `include` variants) and the shell selector's basic portfolio (#406).
 *
 * While the enriched list is mounted its refetch also refreshes the selector, so the
 * organization's competitions are read once. Any selector read started before the change is
 * cancelled first so it cannot land after (or invalidate) the fresh list, and the selector reads
 * on its own when the enriched refetch did not refresh it (e.g. Inicio unmounted mid-read).
 */
export async function invalidateOrganizationCompetitions(
  queryClient: QueryClient,
  organizationId: string,
): Promise<void> {
  const baseKey = queryKeys.competitions.byOrganization(organizationId);
  const selectorKey = queryKeys.competitions.byOrganizationSelector(organizationId);
  const selectorHash = hashKey(selectorKey);
  const invalidateEnriched = () =>
    queryClient.invalidateQueries({
      queryKey: baseKey,
      predicate: (query) => hashKey(query.queryKey) !== selectorHash,
    });
  const enrichedActive =
    queryClient.getQueryCache().find({ queryKey: baseKey, exact: true })?.isActive() === true;
  if (!enrichedActive) {
    await Promise.all([
      invalidateEnriched(),
      queryClient.invalidateQueries({ queryKey: selectorKey, exact: true }),
    ]);
    return;
  }
  await queryClient.cancelQueries({ queryKey: selectorKey, exact: true });
  await Promise.all([
    invalidateEnriched(),
    queryClient.invalidateQueries({ queryKey: selectorKey, exact: true, refetchType: "none" }),
  ]);
  if (queryClient.getQueryState(selectorKey)?.isInvalidated) {
    await queryClient.refetchQueries({ queryKey: selectorKey, exact: true, type: "active" });
  }
}
