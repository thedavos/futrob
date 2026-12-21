import { useRef, useState, type ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Button,
  Logo,
  Stepper,
  typography,
  useExternalSync,
  type StepperStep,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { ArrowLeftIcon } from "@phosphor-icons/react";
import type { OnboardingPathDto, OnboardingStepDto } from "@futrob/api-contracts";
import jersey from "@/assets/illustration-my-stats.webp";
import shield from "@/assets/illustration-registration.webp";
import trophy from "@/assets/illustration-create-competition.webp";
import envelope from "@/assets/illustration-invitations.webp";
import stadium from "@/assets/kickoff-stadium.svg";
import {
  SupportErrorAlert,
  type SupportError,
  type SupportErrorAlertCopy,
} from "@/shared/presentation/support-error-alert.tsx";
import { LocaleSelect } from "@/shared/presentation/i18n/locale-select.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

interface OnboardingShellProps {
  readonly steps?: readonly StepperStep[];
  readonly currentStepId: OnboardingStepDto;
  readonly reviewPath?: OnboardingPathDto;
  readonly onBack?: () => void;
  readonly saving?: boolean;
  readonly title: string;
  readonly description: string;
  readonly error?: SupportError | null;
  readonly children: ReactNode;
}

const reviewImages = { player: jersey, organization: trophy, invitation: envelope };
const enter = stylex.keyframes({
  from: { opacity: 0.8, translate: "0 6px" },
  to: { opacity: 1, translate: "0 0" },
});

const styles = stylex.create({
  main: {
    minHeight: "100svh",
    backgroundColor: colors.background,
    color: colors.foreground,
    position: "relative",
    isolation: "isolate",
  },
  stadium: {
    position: "absolute",
    inset: 0,
    zIndex: -1,
    width: "100%",
    height: "100%",
    opacity: { default: 0.28, [media.sm]: 0.46 },
    maskImage: "linear-gradient(to bottom, transparent 1.5rem, black 7.5rem)",
    pointerEvents: "none",
  },
  fieldBackdrop: {
    maskImage:
      "linear-gradient(to bottom, transparent 2rem, black 10rem, rgba(0,0,0,.48) 48%, black 82%)",
  },
  brand: {
    display: "flex",
    gap: "0.5rem",
    alignItems: "center",
  },
  brandLogo: {
    height: "2rem",
    width: "auto",
  },
  entranceBody: {
    maxWidth: "60rem",
    paddingBottom: { default: "2rem", [media.sm]: "5rem" },
  },
  entranceTitle: {
    fontSize: { default: "clamp(1.625rem, 7vw, 2rem)", [media.sm]: "clamp(2.25rem, 4vw, 3rem)" },
  },
  inner: {
    marginInline: "auto",
    display: "flex",
    minHeight: "100svh",
    width: "100%",
    maxWidth: "64rem",
    flexDirection: "column",
    paddingInline: {
      default: "1.25rem",
      [media.sm]: "2rem",
    },
    paddingBlock: {
      default: "1.5rem",
      [media.sm]: "2.5rem",
    },
  },
  chrome: {
    display: "grid",
    gridTemplateColumns: { default: "1fr auto", [media.lg]: "1fr auto 1fr" },
    alignItems: "center",
    rowGap: "1rem",
  },
  tools: {
    gridColumnStart: { default: 2, [media.lg]: 3 },
    gridRowStart: 1,
    display: "flex",
    gap: { default: 0, [media.sm]: "0.5rem" },
    alignItems: "center",
    justifySelf: "end",
  },
  back: {
    color: colors.mutedForeground,
    minWidth: "var(--control-height-touch)",
    paddingLeft: "0.5rem",
    paddingRight: "0.5rem",
  },
  backLabel: {
    display: { default: "inline", "@media (max-width: 22rem)": "none" },
  },
  stepper: {
    gridColumn: { default: "1 / -1", [media.lg]: "2 / 3" },
    gridRowStart: { default: 2, [media.lg]: 1 },
    justifySelf: "center",
    maxWidth: "30rem",
  },
  body: {
    marginInline: "auto",
    display: "flex",
    width: "100%",
    maxWidth: "31rem",
    flexGrow: 1,
    flexDirection: "column",
    justifyContent: "center",
    paddingTop: { default: "1.5rem", [media.sm]: "2.5rem" },
    paddingBottom: { default: "1rem", [media.sm]: "4rem" },
  },
  entering: {
    animationName: { default: enter, [media.reduceMotion]: "none" },
    animationDuration: "var(--duration-normal)",
    animationTimingFunction: "var(--ease-standard)",
  },
  header: {
    marginInline: "auto",
    marginBottom: { default: "1.5rem", [media.sm]: "2rem" },
    display: "grid",
    justifyItems: "center",
    maxWidth: "42rem",
    gap: "0.75rem",
    textAlign: "center",
    textWrap: "balance",
  },
  image: {
    width: "100%",
    height: { default: "clamp(4.5rem, 11svh, 6rem)", [media.sm]: "clamp(6rem, 14svh, 8rem)" },
    objectFit: "contain",
  },
  title: {
    fontSize: { default: "clamp(1.625rem, 7vw, 2rem)", [media.sm]: "2.25rem" },
    lineHeight: 1.12,
    outlineWidth: 0,
    outlineStyle: "none",
  },
  description: {
    color: colors.mutedForeground,
    textWrap: "balance",
  },
  error: {
    marginBottom: "1.5rem",
    outlineWidth: 0,
    outlineStyle: "none",
  },
});

export function OnboardingShell({
  steps,
  currentStepId,
  reviewPath = "player",
  onBack,
  saving,
  title,
  description,
  error,
  children,
}: OnboardingShellProps) {
  const { t } = useI18n();
  const [entering, setEntering] = useState(currentStepId !== "intention");
  const focusedStep = useRef<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  useExternalSync(() => {
    // Activity reconnects effects on tab return. Only a new step should move focus.
    if (focusedStep.current === currentStepId) return;
    focusedStep.current = currentStepId;
    titleRef.current?.focus();
  }, [currentStepId]);

  useExternalSync(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  const supportCopy: SupportErrorAlertCopy = {
    retryAfter: (seconds) => t("support.retryAfter", { seconds }),
    codeLabel: t("support.codeLabel"),
    copyAria: t("support.copy.aria"),
    copyAction: t("support.copy.action"),
    copyDone: t("support.copy.done"),
    copySuccess: t("support.copy.success"),
    copyFailure: t("support.copy.failure"),
  };
  const entrance = currentStepId === "intention";
  const image = {
    intention: null,
    "game-account": jersey,
    club: shield,
    invitation: envelope,
    organization: trophy,
    review: reviewImages[reviewPath],
  }[currentStepId];
  const logo = applyStyles(styles.brandLogo);

  return (
    <main {...applyStyles(styles.main)}>
      <img
        alt=""
        data-outline="none"
        src={stadium}
        {...applyStyles(styles.stadium, !entrance && styles.fieldBackdrop)}
      />
      <div {...applyStyles(styles.inner)}>
        <div {...applyStyles(styles.chrome)}>
          <div {...applyStyles(styles.brand)}>
            <Logo className={logo.className} style={logo.style} />
            <span {...applyStyles(typography.heading)}>Futrob</span>
          </div>
          {steps && (
            <Stepper
              aria-label={t("onboarding.shell.progress")}
              className={styles.stepper}
              inline
              currentStepId={currentStepId}
              mobileSummary={(current, total, label) =>
                t("onboarding.shell.stepSummary", { current, label, total })
              }
              steps={steps}
            />
          )}

          <div {...applyStyles(styles.tools)}>
            {onBack && (
              <Button
                variant="ghost"
                aria-label={t("common.back")}
                className={styles.back}
                disabled={saving}
                onClick={onBack}
              >
                <ArrowLeftIcon aria-hidden="true" data-icon="inline-start" />
                <span {...applyStyles(styles.backLabel)}>{t("common.back")}</span>
              </Button>
            )}
            <LocaleSelect />
          </div>
        </div>
        <section
          {...applyStyles(
            styles.body,
            entrance && styles.entranceBody,
            entering && styles.entering,
          )}
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget) setEntering(false);
          }}
        >
          <header {...applyStyles(styles.header)}>
            {image && <img alt="" data-outline="none" src={image} {...applyStyles(styles.image)} />}
            <h1
              ref={titleRef}
              tabIndex={-1}
              {...applyStyles(typography.heading, styles.title, entrance && styles.entranceTitle)}
            >
              {title}
            </h1>
            <p {...applyStyles(typography.subtitle, styles.description)}>{description}</p>
          </header>
          {error ? (
            <div ref={errorRef} tabIndex={-1} {...applyStyles(styles.error)}>
              <SupportErrorAlert copy={supportCopy} error={error} />
            </div>
          ) : null}
          {children}
        </section>
      </div>
    </main>
  );
}
