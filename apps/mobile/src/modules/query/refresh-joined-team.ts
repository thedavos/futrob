import type { QueryClient } from "@tanstack/react-query";
import type { SessionGeneration } from "@/modules/identity/session-store";
import { mobileQueryKeys } from "./query-keys";

/**
 * Joining a Team changes which competitions, Teams and contexts are mine. A first read still on
 * its way was asked before joining: invalidating alone would keep its answer, so it is cancelled.
 */
export async function refreshJoinedTeam(
  client: QueryClient,
  generation: SessionGeneration,
): Promise<void> {
  const keys = [
    mobileQueryKeys.playerHomeAll(generation),
    mobileQueryKeys.playerSpace(generation),
    mobileQueryKeys.teamOrganization(generation),
    mobileQueryKeys.workspaceOptions(generation),
  ];
  await Promise.all(keys.map((queryKey) => client.cancelQueries({ queryKey })));
  for (const queryKey of keys) void client.invalidateQueries({ queryKey });
}
