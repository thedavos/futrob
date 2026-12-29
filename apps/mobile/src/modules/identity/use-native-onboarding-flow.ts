import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { OnboardingStepDto } from "@futrob/api-contracts";
import { getFutrobClient } from "@/modules/api/futrob-client";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";
import { NativeOnboardingFlow } from "./onboarding-flow.ts";
import { clearPendingInvitation, peekPendingInvitation } from "./onboarding-draft.ts";
import { getSession } from "./session-store.ts";
import { useSessionGateQuery } from "./use-session-gate-query.ts";
import { routeForOnboardingStatus, type GateResult } from "./session-gate.ts";

/** Publish the acknowledged step before routing, so the gate never redirects to stale progress. */
export function useAdvanceOnboarding() {
  const client = useQueryClient();
  const generation = useSessionGeneration();
  return async (flow: NativeOnboardingFlow, step: OnboardingStepDto) => {
    const status = await flow.goTo(step);
    if (status.completed || status.currentStep !== step) return;
    const route = routeForOnboardingStatus(status);
    const key = mobileQueryKeys.sessionGate(generation);
    await client.cancelQueries({ queryKey: key, exact: true });
    client.setQueryData<GateResult>(key, (gate) =>
      gate?.kind === "onboarding" ? { ...gate, status, route } : gate,
    );
  };
}

export function useNativeOnboardingFlow(step: OnboardingStepDto) {
  const queryClient = useQueryClient();
  const generation = useSessionGeneration();
  const gate = useSessionGateQuery();
  const advance = useAdvanceOnboarding();
  return useQuery({
    queryKey: mobileQueryKeys.onboardingFlow(generation, step),
    gcTime: 0,
    enabled: gate.data?.kind === "onboarding",
    queryFn: async (): Promise<NativeOnboardingFlow> => {
      const result = queryClient.getQueryData<GateResult>(mobileQueryKeys.sessionGate(generation));
      if (result?.kind !== "onboarding") throw new Error("not onboarding");
      const session = await getSession();
      if (!session) throw new Error("no session");
      const next = await NativeOnboardingFlow.load(
        session.user.id,
        result.status,
        getFutrobClient(),
      );
      const pending = await peekPendingInvitation();
      if (pending) {
        await next.update({ path: "invitation", invitationToken: pending });
        await advance(next, "invitation");
        await clearPendingInvitation();
        return next;
      }
      if (step === "intention" && !next.draft.path) {
        await next.update({ path: "player" });
        await advance(next, "game-account");
        return next;
      }
      if (step === "review" && next.draft.path === "invitation") {
        await next.reinspectRestoredInvitation();
      }
      return next;
    },
  });
}
