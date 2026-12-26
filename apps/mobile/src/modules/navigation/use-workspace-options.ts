import { useQuery } from "@tanstack/react-query";
import { buildWorkspaceOptions, FutrobApiError, type WorkspaceOptions } from "@futrob/sdk";
import { getFutrobClient } from "@/modules/api/futrob-client";
import { onProductUnauthorized } from "@/modules/identity/session-lifecycle";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";

async function loadWorkspaceOptions(signal: AbortSignal): Promise<WorkspaceOptions> {
  const client = getFutrobClient();
  try {
    const bootstrap = await client.identity.getBootstrap({}, { signal });
    return buildWorkspaceOptions({
      memberships: bootstrap.memberships,
      competitions: bootstrap.accessibleCompetitions,
      externalClubs: bootstrap.player.externalClubs,
    });
  } catch (error) {
    if (error instanceof FutrobApiError && error.status === 401) {
      await onProductUnauthorized(() => undefined);
    }
    throw error;
  }
}

/** The context selector's groups: the actor's clubs, competitions and organizations. */
export function useWorkspaceOptions() {
  const generation = useSessionGeneration();
  return useQuery({
    queryKey: mobileQueryKeys.workspaceOptions(generation),
    queryFn: ({ signal }) => loadWorkspaceOptions(signal),
    // The session gate refreshes it on every bootstrap.
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
}

export function isUnauthorizedError(error: Error | null): boolean {
  return error instanceof FutrobApiError && error.status === 401;
}
