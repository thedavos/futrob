import { useCallback } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { OnboardingStepDto } from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { getFutrobClient } from "@/modules/api/futrob-client";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";
import { NativeOnboardingFlow } from "./onboarding-flow.ts";
import {
  clearPendingInvitation,
  peekPendingInvitation,
  readPendingInvitation,
  savePendingInvitation,
} from "./onboarding-draft.ts";
import { getSession, type SessionGeneration } from "./session-store.ts";
import { isTerminalInvitationCode } from "./invitation-link-accept.ts";
import { useSessionGateQuery } from "./use-session-gate-query.ts";
import { routeForOnboardingStatus, type GateResult } from "./session-gate.ts";

export type NativeOnboardingLoad = {
  readonly flow: NativeOnboardingFlow;
  /** Why the restored invitation could not be checked; the review still opens to change it. */
  readonly invitationError?: Error;
  readonly linkFailure?: { readonly mode: "verify" | "retry" | "terminal"; readonly error?: Error };
};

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
  if (status.completed || status.currentStep !== step) return;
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
  queryClient.setQueryData<NativeOnboardingLoad>(flowKey, { flow });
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

async function checkPendingLink(flow: NativeOnboardingFlow) {
  const pending = await readPendingInvitation();
  if (!pending) return null;
  const { token, mode } = pending;
  if (mode !== "resume") return { kind: "failed", failure: { mode } } as const;
  try {
    const preview = await flow.gateway.organizations.previewInvitation({ token });
    if ((await peekPendingInvitation()) !== token) return null;
    return { kind: preview.kind, token } as const;
  } catch (caught) {
    const error = caught instanceof Error ? caught : new Error("invitation not checked");
    const code = error instanceof FutrobApiError ? error.code : "";
    const recovery = isTerminalInvitationCode(code)
      ? "terminal"
      : code === "organizations.invitation_invalid"
        ? "verify"
        : "retry";
    if ((await peekPendingInvitation()) !== token) return null;
    if (recovery === "terminal") await clearPendingInvitation();
    else await savePendingInvitation(token, recovery);
    return { kind: "failed", failure: { mode: recovery, error } } as const;
  }
}

export function useNativeOnboardingFlow(step: OnboardingStepDto) {
  const queryClient = useQueryClient();
  const generation = useSessionGeneration();
  const gate = useSessionGateQuery();
  return useQuery({
    queryKey: mobileQueryKeys.onboardingFlow(generation, step),
    gcTime: 0,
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
      const link = await checkPendingLink(next);
      const linkFailure = link?.kind === "failed" ? link.failure : undefined;
      if (link?.kind === "competition") {
        await next.update({ path: "invitation", invitationToken: link.token });
        await goToStep(queryClient, generation, next, "invitation");
        if ((await peekPendingInvitation()) === link.token) await clearPendingInvitation();
      } else if (link?.kind === "organization") {
        // The session gate resumes organization links after personal onboarding.
        if (next.draft.path !== "player") await next.update({ path: "player" });
        if (step !== "review" && step !== "game-account" && step !== "club") {
          await goToStep(queryClient, generation, next, "review");
        }
      } else if (step === "review" && next.draft.path === "invitation") {
        // A failed incoming link says nothing about the code already in the draft.
        try {
          await next.reinspectRestoredInvitation();
        } catch (caught) {
          return {
            flow: next,
            linkFailure,
            invitationError: caught instanceof Error ? caught : new Error("invitation not checked"),
          };
        }
      } else if (!link && step === "intention" && !next.draft.path) {
        await next.update({ path: "player" });
        await goToStep(queryClient, generation, next, "game-account");
      }
      return { flow: next, linkFailure };
    },
  });
}
