"use client";

import { UserIcon } from "@phosphor-icons/react";
import { useId, useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  ChoiceGroup,
  Field,
  FieldError,
  FieldLabel,
  InputWithIcon,
  typography,
} from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import type { GamePlatformDto } from "@futrob/api-contracts";
import { GAME_PLATFORM } from "@futrob/shared-kernel";
import { FieldsetError } from "@/shared/presentation/forms/fieldset-error.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import { PlatformChoice } from "../fields/platform-choice.tsx";
import { OnboardingActions } from "../onboarding-actions.tsx";
import { useOnboardingFlow } from "../onboarding-flow.tsx";
import { OnboardingShell } from "../onboarding-shell.tsx";
import { stepsForPath } from "../onboarding-step-meta.ts";

const styles = stylex.create({
  body: {
    display: "grid",
    gap: "1.25rem",
  },
  fieldset: {
    margin: 0,
    minWidth: 0,
    borderWidth: 0,
    padding: 0,
  },
  legend: { marginBottom: "0.5rem" },
  platformGrid: {
    gap: "0.5rem",
    gridTemplateColumns: {
      default: "repeat(6, minmax(0, 1fr))",
      [media.sm]: "1.2fr repeat(4, minmax(0, 1fr))",
    },
  },
});

export function GameAccountStep() {
  const flow = useOnboardingFlow();
  const { t } = useI18n();
  const path = flow.path ?? "player";
  const platformLabelId = useId();
  const validationErrorId = useId();
  const identifierRef = useRef<HTMLInputElement>(null);
  const [validationErrorKey, setValidationErrorKey] = useState<ParameterlessMessageKey | null>(
    null,
  );
  const validationError = validationErrorKey ? t(validationErrorKey) : null;
  const draft = flow.draft;
  const hasAny = Boolean(draft.gameAccountIdentifier.trim() || draft.platform);
  const invalidField = validationError
    ? !draft.gameAccountIdentifier.trim()
      ? "identifier"
      : !draft.platform
        ? "platform"
        : null
    : null;

  function continueAfterAccount() {
    if (!draft.gameAccountIdentifier.trim()) {
      setValidationErrorKey("onboarding.account.identifier.required");
      identifierRef.current?.focus();
      return;
    }
    if (!draft.platform) {
      setValidationErrorKey("onboarding.account.platform.required");
      document.querySelector<HTMLElement>("[data-platform-group] [role=radio]")?.focus();
      return;
    }
    flow.updateDraft({
      gameAccountIdentifier: draft.gameAccountIdentifier.trim(),
    });
    void flow.goTo(path === "player" ? "club" : "review", path);
  }

  return (
    <OnboardingShell
      currentStepId="game-account"
      description={t("onboarding.account.description")}
      onBack={() =>
        void flow.goTo(
          path === "organization"
            ? "organization"
            : path === "invitation"
              ? "invitation"
              : "intention",
          path,
        )
      }
      saving={flow.saving}
      error={flow.error}
      steps={stepsForPath(t, path, flow.draft.organizationAccountStep)}
      title={t("onboarding.account.title")}
    >
      <div {...applyStyles(styles.body)}>
        <Field invalid={Boolean(validationError && !draft.gameAccountIdentifier.trim())}>
          <FieldLabel htmlFor="game-account-identifier">
            {t("onboarding.account.identifier.label")}
          </FieldLabel>
          <InputWithIcon
            startIcon={UserIcon}
            aria-describedby={invalidField === "identifier" ? validationErrorId : undefined}
            aria-invalid={Boolean(validationError && !draft.gameAccountIdentifier.trim())}
            autoComplete="off"
            id="game-account-identifier"
            maxLength={80}
            onChange={(event) => {
              flow.updateDraft({ gameAccountIdentifier: event.target.value });
              setValidationErrorKey(null);
            }}
            placeholder={t("onboarding.account.identifier.placeholder")}
            ref={identifierRef}
            value={draft.gameAccountIdentifier}
          />
          {invalidField === "identifier" ? (
            <FieldError id={validationErrorId} match>
              {validationError}
            </FieldError>
          ) : null}
        </Field>

        <fieldset {...applyStyles(styles.fieldset)} data-platform-group="">
          <legend {...applyStyles(typography.label, styles.legend)} id={platformLabelId}>
            {t("onboarding.account.platform.label")}
          </legend>
          <ChoiceGroup<GamePlatformDto | "">
            aria-describedby={invalidField === "platform" ? validationErrorId : undefined}
            aria-invalid={invalidField === "platform"}
            aria-labelledby={platformLabelId}
            className={styles.platformGrid}
            onValueChange={(value) => {
              if (value) flow.updateDraft({ platform: value });
              setValidationErrorKey(null);
            }}
            value={draft.platform ?? ""}
          >
            <PlatformChoice value={GAME_PLATFORM.PLAYSTATION} />
            <PlatformChoice value={GAME_PLATFORM.XBOX} />
            <PlatformChoice value={GAME_PLATFORM.PC} />
            <PlatformChoice shortLabel="Switch 1" value={GAME_PLATFORM.NINTENDO_SWITCH_1} />
            <PlatformChoice shortLabel="Switch 2" value={GAME_PLATFORM.NINTENDO_SWITCH_2} />
          </ChoiceGroup>
          {invalidField === "platform" ? (
            <FieldsetError id={validationErrorId}>{validationError}</FieldsetError>
          ) : null}
        </fieldset>
      </div>
      <OnboardingActions
        loading={flow.saving}
        // Identity is declared, never verified (DEC-073): the CTA saves what was typed.
        // With nothing typed, skipping is the only way forward.
        disabled={!hasAny}
        onPrimary={continueAfterAccount}
        onSecondary={() => {
          flow.clearGameAccount();
          setValidationErrorKey(null);
          void flow.goTo(path === "player" ? "club" : "review", path);
        }}
        primaryLabel={
          path === "player"
            ? t("onboarding.account.saveContinue")
            : t("onboarding.account.saveReview")
        }
      />
    </OnboardingShell>
  );
}
