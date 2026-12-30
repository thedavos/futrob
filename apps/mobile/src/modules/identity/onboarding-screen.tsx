import { StadiumBackdrop } from "@/ui/player-art";
import { EmailVerificationNotice } from "@/modules/account/email-verification-notice";
import { onboardingErrorMessage } from "./onboarding-error-message.ts";
import { OnboardingHeader } from "./onboarding-header.tsx";
import { useSessionGateQuery } from "./use-session-gate-query";
import { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import type { ExternalClubDto, OnboardingStepDto } from "@futrob/api-contracts";
import { theme } from "@/theme/theme";
import { Button, EmptyState, Screen, Text } from "@/ui";
import { retryPendingInvitation } from "./onboarding-draft";
import { GateBoundary } from "./gate-boundary.tsx";
import type { NativeOnboardingFlow } from "./onboarding-flow.ts";
import { stepsForPath, accountIsValid, missingRequiredStep } from "./onboarding-flow.ts";
import { useMobileCopy } from "./mobile-copy.ts";
import { OnboardingFields } from "./onboarding-fields.tsx";
import { nativeRoute } from "./native-route.ts";
import { useGoToOnboardingStep, useNativeOnboardingFlow } from "./use-native-onboarding-flow.ts";

export function OnboardingScreen({ step }: { step: OnboardingStepDto }) {
  const router = useRouter();
  const { language, t } = useMobileCopy();
  const gate = useSessionGateQuery();
  const flowQuery = useNativeOnboardingFlow(step);
  const goToStep = useGoToOnboardingStep();
  const flow = flowQuery.data?.flow ?? null;
  const [, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clubQuery, setClubQuery] = useState("");
  const [clubs, setClubs] = useState<readonly ExternalClubDto[]>([]);
  const refresh = () => setRevision((value) => value + 1);
  const invitationError = !flow?.preview ? flowQuery.data?.invitationError : undefined;
  const linkFailure = flowQuery.data?.linkFailure;
  const failure = flowQuery.error ?? invitationError;
  const linkMessage =
    linkFailure &&
    (flow?.preview
      ? t("otherInvitationError")
      : linkFailure.error
        ? onboardingErrorMessage(linkFailure.error, language, t)
        : t(linkFailure.mode === "verify" ? "invalidInvitation" : "invitationErrorTitle"));
  const loadError = error ?? (failure ? onboardingErrorMessage(failure, language, t) : linkMessage);

  function showError(cause: Error | null) {
    setError(cause ? onboardingErrorMessage(cause, language, t) : t("genericError"));
  }

  async function change(patch: Parameters<NativeOnboardingFlow["update"]>[0]) {
    if (!flow) return;
    setError(null);
    const saving = flow.update(patch);
    refresh();
    try {
      await saving;
    } catch (caught) {
      showError(caught instanceof Error ? caught : null);
    }
  }

  async function run(operation: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await operation();
    } catch (caught) {
      showError(caught instanceof Error ? caught : null);
    } finally {
      setBusy(false);
    }
  }

  async function goTo(nextStep: OnboardingStepDto) {
    if (!flow) return;
    await goToStep(flow, nextStep);
  }

  const steps = flow?.draft.path
    ? stepsForPath(flow.draft.path, flow.draft.organizationAccountStep)
    : [];
  const previous = steps[steps.indexOf(step) - 1];
  const next = steps[steps.indexOf(step) + 1];

  async function continueFlow(withAccount = false) {
    if (!flow) return;
    if (step === "organization") {
      if (!flow.draft.organizationName.trim()) throw new Error(t("required"));
      const available = await flow.gateway.organizations.checkNameAvailability({
        name: flow.draft.organizationName.trim(),
      });
      if (!available.available) throw new Error(t("organizationTaken"));
    }
    if (step === "game-account" && !accountIsValid(flow.draft))
      throw new Error(t("incompleteAccount"));
    if (step === "invitation" && (!flow.preview || !flow.draft.invitationToken.trim())) {
      await flow.inspectInvitation();
      refresh();
    }
    if (step === "organization") {
      await change({
        organizationAccountStep: withAccount,
        gameAccount: withAccount ? flow.draft.gameAccount : {},
      });
      await goTo(withAccount ? "game-account" : "review");
      return;
    }
    if (next) await goTo(next);
  }

  return (
    <GateBoundary
      mode="onboarding"
      route={`/(onboarding)/${step === "intention" ? "welcome" : step}`}
    >
      <Screen scroll centered={false} gutter={24} background={<StadiumBackdrop />}>
        <View
          style={{
            flexGrow: 1,
            gap: theme.spacing[2],
            maxWidth: 420,
            width: "100%",
            alignSelf: "center",
          }}
        >
          <OnboardingHeader
            step={step}
            playerPath={flow?.draft.path === "player"}
            onBack={previous ? () => void run(() => goTo(previous)) : undefined}
          />
          {loadError ? (
            <Text color="danger" accessibilityRole="alert">
              {loadError}
            </Text>
          ) : null}
          {linkFailure && linkFailure.mode !== "terminal" ? (
            <>
              {step !== "invitation" && linkFailure.mode === "verify" ? (
                <EmailVerificationNotice hint={t("verifyInvitationLink")} />
              ) : null}
              <Button
                variant="outline"
                label={t("retry")}
                disabled={busy || flowQuery.isFetching}
                onPress={() =>
                  void run(async () => {
                    await retryPendingInvitation();
                    await flowQuery.refetch();
                  })
                }
              />
            </>
          ) : null}
          {flow ? (
            <OnboardingFields
              flow={flow}
              step={step}
              t={t}
              language={language}
              busy={busy}
              clubQuery={clubQuery}
              setClubQuery={setClubQuery}
              clubs={clubs}
              setClubs={setClubs}
              change={change}
              run={run}
              goTo={goTo}
              refresh={refresh}
            />
          ) : (
            <EmptyState
              title={language === "es" ? "Cargando" : "Loading"}
              description={t("saved")}
            />
          )}
          {flow && step !== "intention" ? (
            <View style={{ marginTop: "auto", gap: theme.spacing[2] }}>
              <View
                style={{
                  flexDirection: step === "organization" ? "row" : "column",
                  gap: theme.spacing[2],
                }}
              >
                {step === "review" ? (
                  <Button
                    label={
                      flow.draft.path === "player"
                        ? language === "es"
                          ? "Entrar a Futrob"
                          : "Enter Futrob"
                        : t("confirm")
                    }
                    loading={busy}
                    disabled={
                      missingRequiredStep(flow.draft) !== null ||
                      (flow.draft.path === "invitation" && !flow.preview)
                    }
                    onPress={() =>
                      void run(async () => {
                        const result = await flow.finish();
                        await gate.refetch();
                        router.replace(nativeRoute(result.route));
                      })
                    }
                  />
                ) : (
                  <Button
                    style={step === "organization" ? { flex: 1 } : undefined}
                    label={
                      step === "club" && flow.draft.club
                        ? (language === "es" ? "Elegir " : "Select ") + flow.draft.club.name
                        : t("continue")
                    }
                    loading={busy}
                    onPress={() => void run(() => continueFlow())}
                  />
                )}
                {step === "organization" ? (
                  <Button
                    variant="outline"
                    style={{ flex: 1 }}
                    label={t("createGameAccount")}
                    disabled={busy}
                    onPress={() => void run(() => continueFlow(true))}
                  />
                ) : null}
              </View>
              {step === "game-account" || step === "club" ? (
                <Button
                  variant="ghost"
                  label={
                    language === "es"
                      ? step === "club"
                        ? "Omitir por ahora"
                        : "Ahora no"
                      : t("skip")
                  }
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      await flow.update(step === "club" ? { club: null } : { gameAccount: {} });
                      refresh();
                      await continueFlow();
                    })
                  }
                />
              ) : null}
            </View>
          ) : null}
        </View>
      </Screen>
    </GateBoundary>
  );
}
