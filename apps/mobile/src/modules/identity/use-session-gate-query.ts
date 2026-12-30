import { useQuery, useQueryClient } from "@tanstack/react-query";
import { buildWorkspaceOptions } from "@futrob/sdk";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { seedUnchangedQueries } from "@/modules/query/seed-query-data";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";
import { pendingRosterInvitation, readPendingInvitation } from "./onboarding-draft.ts";
import { resolveSessionGate } from "./session-gate.ts";

export function useSessionGateQuery() {
  const queryClient = useQueryClient();
  const generation = useSessionGeneration();
  return useQuery({
    queryKey: mobileQueryKeys.sessionGate(generation),
    queryFn: async () => {
      const seed = seedUnchangedQueries(queryClient);
      const gate = await resolveSessionGate(undefined, (bootstrap) => {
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
      if (gate.kind !== "ready") return gate;
      const invitation = await readPendingInvitation();
      let route = gate.route;
      if (invitation?.mode === "resume") {
        route = `/invitations/accept/${encodeURIComponent(invitation.token)}`;
      } else {
        const rosterToken = await pendingRosterInvitation();
        if (rosterToken) route = `/roster-invitations/accept/${encodeURIComponent(rosterToken)}`;
      }
      // Keep deferred links in SecureStore until the player chooses to retry.
      return {
        ...gate,
        route,
        hasDeferredInvitation: invitation !== null && invitation.mode !== "resume",
      };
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
