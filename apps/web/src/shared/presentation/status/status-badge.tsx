"use client";

import type { ComponentProps, CSSProperties } from "react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Badge, type HostClassName } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { statusBadgeSpec, type StatusBadgeTarget } from "./status-badge-maps.ts";

const styles = stylex.create({
  icon: {
    width: "0.875rem",
    height: "0.875rem",
    flexShrink: 0,
  },
  inlineLabel: { color: colors.foreground },
});

export type StatusBadgeProps = StatusBadgeTarget & {
  /** Override localized text when the caller has perspective-specific or interpolated copy. */
  readonly label?: string;
  /** Use inline for counters and dense data rows. */
  readonly appearance?: ComponentProps<typeof Badge>["appearance"];
  readonly className?: HostClassName;
  readonly style?: CSSProperties;
};

/**
 * Canonical domain status badge: always renders semantic tone + non-color cue (Phosphor `regular`
 * icon) + localized ES/EN label from exhaustive per-domain maps.
 */
export function StatusBadge({
  label,
  appearance = "soft",
  className,
  style,
  ...target
}: StatusBadgeProps) {
  const { t } = useI18n();
  const spec = statusBadgeSpec(target);
  const IconGlyph = spec.icon;
  const text = label ?? t(spec.labelKey);

  return (
    <Badge
      className={className}
      appearance={appearance}
      data-status-domain={target.domain}
      data-status-value={target.status}
      style={style}
      variant={spec.variant}
    >
      <IconGlyph aria-hidden="true" weight="regular" {...applyStyles(styles.icon)} />
      <span
        {...applyStyles(
          appearance === "inline" &&
            spec.variant !== "neutral" &&
            spec.variant !== "outline" &&
            styles.inlineLabel,
        )}
      >
        {text}
      </span>
    </Badge>
  );
}
