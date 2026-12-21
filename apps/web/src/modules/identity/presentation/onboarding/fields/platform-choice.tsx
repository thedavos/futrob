import * as stylex from "@stylexjs/stylex";
import { applyStyles, ChoiceGroupItem, typography } from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import type { GamePlatformDto } from "@futrob/api-contracts";
import { PlatformLogo } from "@/shared/presentation/platform-logo.tsx";
import { platformLabel } from "../onboarding-step-meta.ts";

const styles = stylex.create({
  choice: {
    minWidth: 0,
    minHeight: { default: "4rem", [media.sm]: "4.75rem" },
    paddingTop: "0.5rem",
    paddingBottom: "0.5rem",
    paddingLeft: "0.125rem",
    paddingRight: "0.125rem",
    borderRadius: "var(--corner-lg)",
    gridColumn: { default: "span 2", [media.sm]: "auto" },
    flexDirection: "column",
    justifyContent: "center",
    gap: "0.375rem",
    color: { default: colors.foreground, ":is([data-checked])": colors.primary },
    borderColor: {
      default: colors.border,
      ":hover": colors.mutedForeground,
      ":is([data-checked])": colors.primary,
      ":is([data-checked]):hover": colors.primary,
    },
    outlineStyle: { default: "none", ":focus-visible": "solid" },
    outlineWidth: 2,
    outlineColor: colors.ring,
    outlineOffset: 2,
  },
  wide: {
    gridColumn: { default: "span 3", [media.sm]: "auto" },
    flexDirection: { default: "row", [media.sm]: "column" },
    minHeight: { default: "var(--control-height-touch)", [media.sm]: "4.75rem" },
  },
  logo: {
    width: { default: "1.375rem", [media.sm]: "1.625rem" },
    height: { default: "1.375rem", [media.sm]: "1.625rem" },
  },
  label: { fontWeight: 650, fontSize: { default: "0.75rem", [media.sm]: "0.8125rem" } },
});

export function PlatformChoice({
  value,
  shortLabel,
}: {
  readonly value: GamePlatformDto;
  readonly shortLabel?: string;
}) {
  const logo = applyStyles(styles.logo);
  const label = platformLabel(value);
  return (
    <ChoiceGroupItem
      value={value}
      aria-label={label}
      className={[styles.choice, Boolean(shortLabel) && styles.wide]}
    >
      <PlatformLogo className={logo.className} platform={value} style={logo.style} />
      <span {...applyStyles(typography.caption, styles.label)}>{shortLabel ?? label}</span>
    </ChoiceGroupItem>
  );
}
