import * as React from "react";
import * as stylex from "@stylexjs/stylex";

import { applyProps, type HostClassName } from "#styles/apply";
import { colors } from "#styles/tokens.stylex";

const styles = stylex.create({
  base: {
    display: "inline-flex",
    minHeight: "1.375rem",
    minWidth: 0,
    maxWidth: "100%",
    width: "fit-content",
    alignItems: "center",
    verticalAlign: "middle",
    gap: "0.25rem",
    borderRadius: "var(--corner-sm)",
    paddingInline: "0.4375rem",
    paddingBlock: "0.1875rem",
    fontSize: "var(--text-xs)",
    lineHeight: "1rem",
    fontWeight: "var(--font-weight-semibold)",
    whiteSpace: "normal",
    overflowWrap: "anywhere",
    backgroundColor: "color-mix(in oklab, currentColor 11%, transparent)",
  },
  inline: {
    backgroundColor: "transparent",
    borderWidth: 0,
    minHeight: "1.25rem",
    paddingInline: 0,
    paddingBlock: 0,
    fontWeight: "var(--font-weight-medium)",
    fontVariantNumeric: "tabular-nums",
  },
  neutral: {
    fontWeight: "var(--font-weight-medium)",
    color: colors.mutedForeground,
  },
  primary: { color: colors.accentForeground },
  approved: { color: colors.approvedSubtleForeground },
  info: { color: colors.info },
  warning: { color: colors.warning },
  destructive: { color: colors.danger },
  emphasis: { color: colors.emphasis },
  outline: {
    fontWeight: "var(--font-weight-medium)",
    color: colors.mutedForeground,
    backgroundColor: "transparent",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    paddingBlock: "0.125rem",
  },
});

const variantStyles = {
  neutral: styles.neutral,
  primary: styles.primary,
  approved: styles.approved,
  info: styles.info,
  warning: styles.warning,
  destructive: styles.destructive,
  emphasis: styles.emphasis,
  outline: styles.outline,
} as const;

export type BadgeVariant = keyof typeof variantStyles;

function Badge({
  className,
  style,
  variant = "neutral",
  appearance = "soft",
  ...props
}: Omit<React.ComponentProps<"span">, "className"> & {
  className?: HostClassName;
  variant?: BadgeVariant;
  appearance?: "soft" | "inline";
}) {
  return (
    <span
      data-slot="badge"
      data-variant={variant}
      {...applyProps(
        className,
        style,
        styles.base,
        variantStyles[variant],
        appearance === "inline" && styles.inline,
      )}
      {...props}
    />
  );
}

export { Badge, variantStyles as badgeVariants };
