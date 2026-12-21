"use client";

import { useState } from "react";
import * as stylex from "@stylexjs/stylex";
import { ArrowRightIcon } from "@phosphor-icons/react";
import { nextOnboardingStep, type OnboardingPathDto } from "@futrob/api-contracts";
import { ONBOARDING_PATH } from "@futrob/identity";
import { applyStyles, typography } from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import trophy from "@/assets/illustration-create-competition.webp";
import invitation from "@/assets/illustration-invitations.webp";
import jersey from "@/assets/illustration-my-stats.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { useOnboardingFlow } from "../onboarding-flow.tsx";
import { OnboardingShell } from "../onboarding-shell.tsx";

const choices = [
  { path: ONBOARDING_PATH.organization, image: trophy },
  { path: ONBOARDING_PATH.invitation, image: invitation },
  { path: ONBOARDING_PATH.player, image: jersey },
] as const;

const enter = stylex.keyframes({
  from: { opacity: 0, translate: "0 8px" },
  to: { opacity: 1, translate: "0 0" },
});

const styles = stylex.create({
  group: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [media.sm]: "repeat(3, minmax(0, 1fr))",
    },
    gap: { default: "0.75rem", [media.md]: "1.25rem" },
  },
  entering: {
    animationName: { default: enter, [media.reduceMotion]: "none" },
    animationDuration: "var(--duration-slow)",
    animationTimingFunction: "var(--ease-standard)",
  },
  choice: {
    display: "flex",
    flexDirection: { default: "row", [media.sm]: "column" },
    alignItems: "center",
    gap: { default: "0.75rem", [media.sm]: "1.25rem" },
    paddingBlock: { default: "1rem", [media.sm]: "1.75rem" },
    paddingInline: { default: "0.875rem", [media.sm]: "clamp(0.875rem, 2vw, 1.5rem)" },
    minWidth: 0,
    textAlign: { default: "start", [media.sm]: "center" },
    backgroundColor: {
      default: colors.card,
      ":hover": colors.surfaceRaised,
      ":active": colors.accent,
    },
    color: colors.foreground,
    cursor: "pointer",
    borderRadius: "var(--corner-2xl)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: { default: colors.border, ":hover": colors.primary, ":active": colors.primary },
    outlineStyle: { default: "none", ":focus-visible": "solid" },
    outlineWidth: 2,
    outlineOffset: 4,
    outlineColor: colors.ring,
    scale: { default: "1", ":active": "0.98" },
    transitionProperty: "background-color, border-color, scale",
    transitionDuration: "var(--duration-normal)",
    transitionTimingFunction: "var(--ease-standard)",
  },
  image: {
    width: { default: "clamp(3.25rem, 17vw, 5rem)", [media.sm]: "100%" },
    height: { default: "clamp(3.25rem, 17vw, 5rem)", [media.sm]: "clamp(7rem, 15vw, 10rem)" },
    objectFit: "contain",
    flexShrink: 0,
    scale: { default: "1", [stylex.when.ancestor(":hover")]: "1.05" },
    transitionProperty: "scale",
    transitionDuration: "var(--duration-slow)",
    transitionTimingFunction: "var(--ease-standard)",
  },
  copy: {
    display: "grid",
    flexGrow: 1,
    alignContent: "start",
    gap: { default: "0.25rem", [media.sm]: "0.5rem" },
  },
  label: {
    fontSize: {
      default: "var(--text-base)",
      [media.sm]: "clamp(0.9375rem, 2.1vw, var(--text-xl))",
    },
  },
  description: {
    textWrap: "balance",
    color: colors.mutedForeground,
  },
  arrow: {
    color: colors.primary,
    flexShrink: 0,
  },
});

export function IntentChoiceStep() {
  // Activity restores the same step after a tab switch. Keep its actions visible on return.
  const [entering, setEntering] = useState(true);
  const flow = useOnboardingFlow();
  const { t } = useI18n();

  function choose(path: OnboardingPathDto) {
    const next = nextOnboardingStep(path, "intention");
    if (next) void flow.goTo(next, path);
  }

  return (
    <OnboardingShell
      currentStepId="intention"
      description={t("onboarding.intention.description")}
      error={flow.error}
      title={t("onboarding.intention.title")}
    >
      <div
        {...applyStyles(styles.group, entering && styles.entering)}
        onAnimationEnd={(event) => {
          if (event.target === event.currentTarget) setEntering(false);
        }}
      >
        {choices.map(({ path, image }) => (
          <button
            key={path}
            type="button"
            disabled={flow.saving}
            onClick={() => choose(path)}
            {...applyStyles(styles.choice, stylex.defaultMarker())}
          >
            <img alt="" data-outline="none" src={image} {...applyStyles(styles.image)} />
            <span {...applyStyles(styles.copy)}>
              <span {...applyStyles(typography.heading, styles.label)}>
                {t(`onboarding.intention.${path}.label`)}
              </span>
              <span {...applyStyles(typography.body, styles.description)}>
                {t(`onboarding.intention.${path}.description`)}
              </span>
            </span>
            <ArrowRightIcon
              aria-hidden="true"
              size={22}
              weight="bold"
              {...applyStyles(styles.arrow)}
            />
          </button>
        ))}
      </div>
    </OnboardingShell>
  );
}
