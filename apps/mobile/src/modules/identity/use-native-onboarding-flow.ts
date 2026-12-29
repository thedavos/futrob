import { useCallback } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { OnboardingStepDto } from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { getFutrobClient } from "@/modules/api/futrob-client";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";
import { NativeOnboardingFlow } from "./onboarding-flow.ts";
import { clearPendingInvitation, peekPendingInvitation } from "./onboarding-draft.ts";
import { getSession, type SessionGeneration } from "./session-store.ts";
import { isTerminalInvitationCode } from "./invitation-link-accept.ts";
import { useSessionGateQuery } from "./use-session-gate-query.ts";
import { routeForOnboardingStatus, type GateResult } from "./session-gate.ts";

export type NativeOnboardingLoad =
  | {
      readonly kind: "ready";
      readonly flow: NativeOnboardingFlow;
      /** Why the restored invitation could not be checked; the review still opens to change it. */
      readonly invitationError?: Error;
    }
  | { readonly kind: "redirect"; readonly href: string; readonly flow: NativeOnboardingFlow };

/**
 * Saves `step` and hands the answer to the gate and the same flow to that step's screen. Both read
 * caches: left as they were, the next screen would start from the previous path and drop the draft.
 */
async function goToStep(
  queryClient: QueryClient,
  generation: SessionGeneration,
  flow: NativeOnboardingFlow,
  step: OnboardingStepDto,
): Promise<void> {
  const status = await flow.goTo(step);
  // A gate read that left before the save would bring the previous step back.
  await queryClient.cancelQueries({ queryKey: mobileQueryKeys.sessionGate(generation) });
  queryClient.setQueryData<GateResult>(mobileQueryKeys.sessionGate(generation), {
    kind: "onboarding",
    route: routeForOnboardingStatus(status),
    status,
  });
  const flowKey = mobileQueryKeys.onboardingFlow(generation, step);
  if (step === "review" && flow.draft.path === "invitation" && !flow.preview) {
    // An invitation restored from the draft: the review inspects it while it loads.
    await queryClient.resetQueries({ queryKey: flowKey, exact: true });
    return;
  }
  queryClient.setQueryData<NativeOnboardingLoad>(flowKey, { kind: "ready", flow });
}

export function useGoToOnboardingStep() {
  const queryClient = useQueryClient();
  const generation = useSessionGeneration();
  return useCallback(
    (flow: NativeOnboardingFlow, step: OnboardingStepDto) =>
      goToStep(queryClient, generation, flow, step),
    [queryClient, generation],
  );
}

export function useNativeOnboardingFlow(step: OnboardingStepDto) {
  const queryClient = useQueryClient();
  const generation = useSessionGeneration();
  const gate = useSessionGateQuery();
  return useQuery({
    queryKey: mobileQueryKeys.onboardingFlow(generation, step),
    enabled: gate.data?.kind === "onboarding",
    queryFn: async (): Promise<NativeOnboardingLoad> => {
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
        try {
          const preview = await getFutrobClient().organizations.previewInvitation({
            token: pending,
          });
          if (preview.kind === "competition") {
            await next.update({ path: "invitation", invitationToken: pending });
            await goToStep(queryClient, generation, next, "invitation");
            await clearPendingInvitation();
            if (step === "invitation") return { kind: "ready", flow: next };
            return { kind: "redirect", href: "/(onboarding)/invitation", flow: next };
          }
          // Organization invitations stay outside competition-only onboarding: finish personal
          // onboarding first, then `finish()` and the session gate resume `/invitations/accept/:token`.
          if (next.draft.path !== "player") {
            await next.update({ path: "player" });
          }
          if (step !== "review" && step !== "game-account" && step !== "club") {
            await goToStep(queryClient, generation, next, "review");
            return { kind: "redirect", href: "/(onboarding)/review", flow: next };
          }
        } catch (caught) {
          if (caught instanceof FutrobApiError) {
            if (isTerminalInvitationCode(caught.code)) {
              await clearPendingInvitation();
              return { kind: "ready", flow: next, invitationError: caught };
            }
            if (caught.code === "organizations.invitation_invalid") {
              // Keep the pending token so an unverified recipient can verify their email and recover.
              return { kind: "ready", flow: next, invitationError: caught };
            }
          }
        }
      }
      if (step === "review" && next.draft.path === "invitation") {
        try {
          await next.reinspectRestoredInvitation();
        } catch (caught) {
          return {
            kind: "ready",
            flow: next,
            invitationError: caught instanceof Error ? caught : new Error("invitation not checked"),
          };
        }
      }
      return { kind: "ready", flow: next };
    },
  });
}
