"use client";

import * as stylex from "@stylexjs/stylex";
import { applyStyles, Badge, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { CaretRightIcon, CheckIcon, TrophyIcon } from "@phosphor-icons/react";
import { ShellPitch } from "@/shared/presentation/shell/shell-pitch.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

export const steps = ["information", "format", "rules", "participants", "review"] as const;
export type CompetitionSetupStep = (typeof steps)[number];
const wide = "@container (min-width: 40rem)";
const styles = stylex.create({
  header: {
    position: "relative",
    isolation: "isolate",
    overflow: "hidden",
    paddingBottom: "1rem",
    borderBottomStyle: "solid",
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  pitch: {
    position: "absolute",
    pointerEvents: "none",
    width: "16rem",
    height: "16rem",
    zIndex: -1,
    color: colors.primary,
    opacity: { default: 0.35, [wide]: 0.8 },
    transform: "translateY(-50%) rotate(-24deg)",
    right: { default: "-5rem", [wide]: 0 },
    top: "50%",
  },
  crumb: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    color: colors.mutedForeground,
    marginBottom: "0.5rem",
  },
  name: { minWidth: 0, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" },
  titleRow: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" },
  title: {
    fontSize: { default: "1.25rem", [wide]: "1.5rem" },
    lineHeight: 1.25,
    letterSpacing: "-0.03em",
    margin: 0,
  },
  track: {
    display: "flex",
    alignItems: "center",
    paddingBlock: { default: "0.375rem", [wide]: "0.5rem" },
    borderBottomColor: colors.border,
    borderBottomStyle: "solid",
    borderBottomWidth: { default: 0, [wide]: 1 },
    gap: { default: "0.1875rem", [wide]: "0.625rem" },
  },
  line: {
    height: 1,
    backgroundColor: colors.border,
    flexGrow: 1,
    display: { default: "none", [wide]: "block" },
  },
  step: {
    position: "relative",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexGrow: { default: 1, [wide]: 0 },
    minWidth: 0,
    minHeight: "2.75rem",
    gap: { default: "0.25rem", [wide]: "0.5rem" },
    paddingBlock: "0.375rem",
    paddingInline: 0,
    borderWidth: 0,
    borderRadius: "var(--corner-sm)",
    backgroundColor: "transparent",
    cursor: { default: "pointer", ":disabled": "default" },
    color: {
      default: colors.mutedForeground,
      ":hover": colors.foreground,
      ":is([aria-current=step])": colors.primary,
    },
    outlineColor: { default: null, ":focus-visible": colors.primary },
    outlineStyle: { default: null, ":focus-visible": "solid" },
    outlineWidth: { default: null, ":focus-visible": 2 },
  },
  mark: {
    display: "grid",
    placeItems: "center",
    flexShrink: 0,
    width: "1.5rem",
    height: "1.5rem",
    borderRadius: "var(--corner-full)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  active: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
    color: colors.primaryForeground,
  },
  complete: {
    borderColor: "color-mix(in oklab, var(--primary) 35%, transparent)",
    color: colors.primary,
    backgroundColor: "color-mix(in oklab, var(--primary) 7%, transparent)",
  },
  accent: { color: colors.primary, flexShrink: 0 },
  label: {
    fontSize: { default: "var(--text-xs)", [wide]: "var(--text-sm)" },
    overflowWrap: "anywhere",
  },
  inactive: { display: { default: "none", [wide]: "inline" } },
  progress: {
    display: { default: "block", [wide]: "none" },
    position: "absolute",
    insetInline: 0,
    bottom: 0,
    height: 3,
    borderRadius: "var(--corner-full)",
    backgroundColor: colors.border,
  },
  filled: { backgroundColor: colors.primary },
});

export function SetupNavigation({
  name,
  status,
  registrationOpen,
  currentStep,
  onStepChange,
  busy,
  minimumMet,
}: {
  name: string;
  status: string;
  registrationOpen: boolean;
  currentStep: CompetitionSetupStep;
  onStepChange: (step: CompetitionSetupStep) => void;
  busy: boolean;
  minimumMet: boolean;
}) {
  const { t } = useI18n();
  const index = steps.indexOf(currentStep);
  return (
    <>
      <header {...applyStyles(styles.header)}>
        <ShellPitch {...applyStyles(styles.pitch)} />
        <div {...applyStyles(typography.caption, styles.crumb)}>
          <TrophyIcon size={16} aria-hidden {...applyStyles(styles.accent)} />
          <span {...applyStyles(styles.name)}>{name}</span>
          <CaretRightIcon aria-hidden size={13} />
          {t("competitions.setup.context")}
        </div>
        <div {...applyStyles(styles.titleRow)}>
          <h1 {...applyStyles(typography.heading, styles.title)}>
            {t("competitions.setup.title")}
          </h1>
          <Badge variant={registrationOpen ? "info" : "neutral"}>{status}</Badge>
        </div>
      </header>
      <nav aria-label={t("competitions.setup.stepperLabel")} {...applyStyles(styles.track)}>
        {steps.map((id, n) => {
          const active = id === currentStep;
          const done = n < index && (id !== "participants" || minimumMet);
          const title = t(`competitions.setup.step.${id}`);
          return (
            <StepMarker
              key={id}
              first={n === 0}
              label={title}
              number={n + 1}
              done={done}
              active={active}
              busy={busy}
              onClick={() => onStepChange(id)}
            />
          );
        })}
      </nav>
    </>
  );
}
function StepMarker({
  first,
  label,
  number,
  active,
  done,
  busy,
  onClick,
}: {
  first: boolean;
  label: string;
  number: number;
  active: boolean;
  done: boolean;
  busy: boolean;
  onClick: () => void;
}) {
  const { t } = useI18n();
  return (
    <>
      {!first && <span aria-hidden {...applyStyles(styles.line)} />}
      <button
        type="button"
        disabled={busy}
        aria-label={
          label + " · " + t("competitions.setup.step", { step: number, total: steps.length })
        }
        aria-current={active ? "step" : undefined}
        onClick={active ? undefined : onClick}
        {...applyStyles(typography.label, styles.step)}
      >
        <span
          {...applyStyles(
            typography.caption,
            styles.mark,
            done && styles.complete,
            active && styles.active,
          )}
          aria-hidden
        >
          {done ? <CheckIcon weight="bold" size={14} /> : number}
        </span>
        <span {...applyStyles(styles.label, !active && styles.inactive)}>{label}</span>
        <span aria-hidden {...applyStyles(styles.progress, (active || done) && styles.filled)} />
      </button>
    </>
  );
}
