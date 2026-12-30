import { useQuery } from "@tanstack/react-query";
import { buildWorkspaceOptions, type WorkspaceOptions } from "@futrob/sdk";
import { getFutrobClient } from "@/modules/api/futrob-client";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";

async function loadWorkspaceOptions(signal: AbortSignal): Promise<WorkspaceOptions> {
  const client = getFutrobClient();
  const bootstrap = await client.identity.getBootstrap({}, { signal });
  return buildWorkspaceOptions({
    memberships: bootstrap.memberships,
    competitions: bootstrap.accessibleCompetitions,
    externalClubs: bootstrap.player.externalClubs,
  });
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
