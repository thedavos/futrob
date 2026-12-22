import { useQuery, useQueryClient } from "@tanstack/react-query";
import { buildWorkspaceOptions } from "@futrob/sdk";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { seedUnchangedQueries } from "@/modules/query/seed-query-data";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";
import { pendingRosterInvitation } from "./roster-invitation-link.ts";
import { resolveSessionGate } from "./session-gate.ts";

export function useSessionGateQuery() {
  const queryClient = useQueryClient();
  const generation = useSessionGeneration();
  return useQuery({
    queryKey: mobileQueryKeys.sessionGate(generation),
    queryFn: async () => {
      const seed = seedUnchangedQueries(queryClient);
      const gate = await resolveSessionGate(undefined, (bootstrap) => {
        queryClient.setQueryData(mobileQueryKeys.meBootstrap(generation), bootstrap);
        queryClient.setQueryData(mobileQueryKeys.accountDeletion(generation), bootstrap.deletion);
        seed(mobileQueryKeys.playerProfile(generation), bootstrap.player);
        seed(
          mobileQueryKeys.workspaceOptions(generation),
          buildWorkspaceOptions({
            memberships: bootstrap.memberships,
            competitions: bootstrap.accessibleCompetitions,
            externalClubs: bootstrap.player.externalClubs,
          }),
        );
      });
      const token = gate.kind === "ready" ? await pendingRosterInvitation() : null;
      return token && gate.kind === "ready"
        ? { ...gate, route: `/roster-invitations/accept/${encodeURIComponent(token)}` }
        : gate;
    },
  });
}

export function useResetSessionGate() {
  const queryClient = useQueryClient();
  const generation = useSessionGeneration();
  return () => {
    void queryClient.resetQueries({ queryKey: mobileQueryKeys.sessionGate(generation) });
  };
}
