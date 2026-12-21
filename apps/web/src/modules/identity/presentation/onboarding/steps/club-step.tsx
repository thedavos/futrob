"use client";

import { OnboardingActions } from "../onboarding-actions.tsx";
import { useOnboardingFlow } from "../onboarding-flow.tsx";
import { OnboardingShell } from "../onboarding-shell.tsx";
import { stepsForPath } from "../onboarding-step-meta.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { EaClubLinkForm } from "@/modules/game-data/presentation/ea-club-link-form.tsx";

export function ClubStep() {
  const flow = useOnboardingFlow();
  const { t } = useI18n();
  const selected = flow.draft.selectedExternalClub;

  return (
    <OnboardingShell
      currentStepId="club"
      description={t("onboarding.club.description")}
      onBack={() => void flow.goTo("game-account", "player")}
      saving={flow.saving}
      error={flow.error}
      steps={stepsForPath(t, "player")}
      title={t("onboarding.club.title")}
    >
      <EaClubLinkForm
        busy={flow.saving}
        initialPlatform={flow.draft.platform}
        onClear={() => flow.clearExternalClub()}
        onSelect={(club) => flow.updateDraft({ selectedExternalClub: club })}
        searchExternalClubs={(input, options) => flow.searchExternalClubs(input, options)}
        selected={selected}
      />
      <OnboardingActions
        disabled={!selected}
        loading={flow.saving}
        onPrimary={() => void flow.goTo("review", "player")}
        onSecondary={() => {
          flow.clearExternalClub();
          void flow.goTo("review", "player");
        }}
        primaryLabel={t("onboarding.club.review")}
      />
    </OnboardingShell>
  );
}
