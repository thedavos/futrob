import { OnboardingArt, StadiumBackdrop } from "@/ui/player-art";
import { EmailVerificationNotice } from "@/modules/account/email-verification-notice";
import { BrandBar } from "./player-welcome";
import { useSessionGateQuery } from "./use-session-gate-query";
import { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import type { ExternalClubDto, OnboardingStepDto } from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { theme } from "@/theme/theme";
import { Button, EmptyState, Screen, Text } from "@/ui";
import { retryPendingInvitation } from "./onboarding-draft";
import { GateBoundary } from "./gate-boundary.tsx";
import type { NativeOnboardingFlow } from "./onboarding-flow.ts";
import { stepsForPath, accountIsValid, missingRequiredStep } from "./onboarding-flow.ts";
import { useMobileCopy, type MobileCopyKey, type MobileLanguage } from "./mobile-copy.ts";
import { OnboardingFields } from "./onboarding-fields.tsx";
import { nativeRoute } from "./native-route.ts";
import { useGoToOnboardingStep, useNativeOnboardingFlow } from "./use-native-onboarding-flow.ts";

function apiMessage(
  error: Error,
  language: MobileLanguage,
  t: (key: MobileCopyKey) => string,
): string {
  if (error instanceof FutrobApiError) {
    if (error.status === 401) return t("noSession");
    if (error.code === "api.rate_limited")
      return `${t("rateLimit")}${error.retryAfterSeconds ? ` ${error.retryAfterSeconds}s` : ""}`;
    if (error.code === "organizations.name_conflict") return t("organizationTaken");
    if (error.code.startsWith("organizations.invitation_")) return t("invalidInvitation");
    if (error.requestId) return `${t("genericError")} (${error.requestId})`;
  }
  if (error instanceof TypeError) return t("networkError");
  if (!(error instanceof FutrobApiError)) {
    if (language === "en") {
      if (error.message.startsWith("Completa el paso "))
        return "Complete the missing step before confirming.";
      if (error.message === "Comprueba la invitación antes de confirmar.")
        return "Check the invitation before confirming.";
      if (error.message === "Elige cómo continuar.") return "Choose how to continue.";
      if (error.message === "La invitación cambió. Revísala otra vez.")
        return "The invitation changed. Check it again.";
      if (error.message === "Ingresa la invitación.") return "Enter an invitation code.";
      if (error.message === "Espera a que termine la operación actual.")
        return "Wait for the current action to finish.";
      if (error.message === "Este paso no corresponde al camino elegido.")
        return "This step is not part of your selected path.";
      if (error.message === "La confirmación ya está en curso.")
        return "Confirmation is already in progress.";
    }
    return error.message;
  }
  return language === "es" ? "Ocurrió un error." : "Something went wrong.";
}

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
        ? apiMessage(linkFailure.error, language, t)
        : t(linkFailure.mode === "verify" ? "invalidInvitation" : "invitationErrorTitle"));
  const loadError = error ?? (failure ? apiMessage(failure, language, t) : linkMessage);

  async function change(patch: Parameters<NativeOnboardingFlow["update"]>[0]) {
    if (!flow) return;
    setError(null);
    const saving = flow.update(patch);
    refresh();
    try {
      await saving;
    } catch (caught) {
      setError(
        apiMessage(caught instanceof Error ? caught : new Error(t("genericError")), language, t),
      );
    }
  }

  async function run(operation: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await operation();
    } catch (caught) {
      setError(
        apiMessage(caught instanceof Error ? caught : new Error(t("genericError")), language, t),
      );
    } finally {
      setBusy(false);
    }
  }

  async function goTo(nextStep: OnboardingStepDto) {
    if (!flow) return;
    await goToStep(flow, nextStep);
  }

  function previousStep(): OnboardingStepDto | null {
    if (!flow?.draft.path) return null;
    const steps = stepsForPath(flow.draft.path, flow.draft.organizationAccountStep);
    const index = steps.indexOf(step);
    return index > 0 ? steps[index - 1]! : null;
  }

  function nextStep(): OnboardingStepDto | null {
    if (!flow?.draft.path) return null;
    const steps = stepsForPath(flow.draft.path, flow.draft.organizationAccountStep);
    return steps[steps.indexOf(step) + 1] ?? null;
  }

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
    const next = nextStep();
    if (next) await goTo(next);
  }

  function header() {
    const titleKey = {
      intention: "intention",
      organization: "organization",
      invitation: "invitation",
      "game-account": "account",
      club: "club",
      review: "review",
    } as const satisfies Record<OnboardingStepDto, MobileCopyKey>;
    return (
      <View style={{ gap: theme.spacing[3] }}>
        <BrandBar
          step={
            flow?.draft.path === "player" && step !== "intention"
              ? stepsForPath("player").indexOf(step)
              : undefined
          }
          back={previousStep() ? () => void run(() => goTo(previousStep()!)) : undefined}
        />
        {flow?.draft.path === "player" && step !== "intention" ? (
          <View
            style={{
              flexDirection: "row",
              gap: 6,
              marginTop: theme.spacing[1],
              marginBottom: theme.spacing[2],
            }}
          >
            {stepsForPath("player")
              .slice(1)
              .map((id, index) => (
                <View
                  key={id}
                  style={{
                    flex: 1,
                    height: 3,
                    borderRadius: theme.corner.full,
                    backgroundColor:
                      index < stepsForPath("player").indexOf(step)
                        ? theme.colors.primary
                        : theme.colors.border,
                  }}
                />
              ))}
          </View>
        ) : null}
        <OnboardingArt
          size={step === "club" ? 94 : step === "review" ? 128 : 106}
          name={
            step === "game-account"
              ? "shirt"
              : step === "club"
                ? "team"
                : step === "invitation"
                  ? "invitation"
                  : "registration"
          }
        />
        <Text
          role="page"
          style={{ marginTop: theme.spacing[2], marginBottom: -theme.spacing[1] }}
          accessibilityRole="header"
        >
          {step === "game-account"
            ? language === "es"
              ? "¿Cómo apareces en EA?"
              : "What's your EA ID?"
            : step === "club"
              ? language === "es"
                ? "¿En qué club juegas?"
                : "Which club do you play for?"
              : t(titleKey[step])}
        </Text>
      </View>
    );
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
          {header()}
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
