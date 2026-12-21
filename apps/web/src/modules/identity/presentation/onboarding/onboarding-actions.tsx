import * as stylex from "@stylexjs/stylex";
import { applyStyles, Button } from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { ArrowRightIcon, CircleNotchIcon } from "@phosphor-icons/react";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";

interface OnboardingActionsProps {
  readonly primaryLabel: string;
  readonly onPrimary: () => void;
  readonly disabled?: boolean;
  readonly loading?: boolean;
  readonly onSecondary?: () => void;
  readonly secondaryLabel?: string;
}

const spin = stylex.keyframes({
  to: { transform: "rotate(360deg)" },
});

const styles = stylex.create({
  row: {
    marginTop: "1.5rem",
    display: "flex",
    flexDirection: { default: "column", [media.sm]: "row-reverse" },
    justifyContent: "space-between",
    alignItems: { default: "stretch", [media.sm]: "center" },
    gap: "0.5rem",
  },
  primary: {
    minWidth: { default: 0, [media.sm]: "10rem" },
    whiteSpace: "normal",
    height: "auto",
    minHeight: "var(--control-height-touch)",
  },
  spinner: {
    width: "1rem",
    height: "1rem",
    animationName: { default: spin, [media.reduceMotion]: "none" },
    animationDuration: "1s",
    animationTimingFunction: "linear",
    animationIterationCount: "infinite",
  },
});

export function OnboardingActions({
  primaryLabel,
  onPrimary,
  disabled,
  loading,
  onSecondary,
  secondaryLabel,
}: OnboardingActionsProps) {
  const { t } = useI18n();
  const spinner = applyStyles(styles.spinner);
  return (
    <div {...applyStyles(styles.row)}>
      <Button
        aria-busy={loading}
        className={styles.primary}
        disabled={disabled || loading}
        onClick={onPrimary}
      >
        {primaryLabel}
        {loading ? (
          <CircleNotchIcon
            aria-hidden="true"
            className={spinner.className}
            data-icon="inline-end"
            style={spinner.style}
          />
        ) : (
          <ArrowRightIcon aria-hidden="true" data-icon="inline-end" weight="bold" />
        )}
      </Button>
      {onSecondary && (
        <Button disabled={loading} onClick={onSecondary} variant="ghost">
          {secondaryLabel ?? t("common.skip")}
        </Button>
      )}
    </div>
  );
}
