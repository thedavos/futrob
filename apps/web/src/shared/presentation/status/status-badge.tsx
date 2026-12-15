"use client";

import type { CSSProperties } from "react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Badge, type HostClassName } from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { statusBadgeSpec, type StatusBadgeTarget } from "./status-badge-maps.ts";

const styles = stylex.create({
  icon: {
    width: "0.875rem",
    height: "0.875rem",
    flexShrink: 0,
  },
  dot: {
    width: "0.375rem",
    height: "0.375rem",
    flexShrink: 0,
    borderRadius: "var(--corner-full)",
    backgroundColor: "currentColor",
  },
});

export type StatusBadgeProps = StatusBadgeTarget & {
  /** Override localized text when the caller has perspective-specific or interpolated copy. */
  readonly label?: string;
  /** Icon (default) or dot shape so color is never the sole status cue. */
  readonly indicator?: "icon" | "dot";
  readonly className?: HostClassName;
  readonly style?: CSSProperties;
};

/**
 * Canonical domain status badge: always renders semantic tone + non-color cue (Phosphor `regular`
 * icon or dot) + localized ES/EN label from exhaustive per-domain maps.
 */
export function StatusBadge({
  label,
  indicator = "icon",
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
      data-status-domain={target.domain}
      data-status-value={target.status}
      style={style}
      variant={spec.variant}
    >
      {indicator === "dot" ? (
        <span aria-hidden="true" {...applyStyles(styles.dot)} />
      ) : (
        <IconGlyph aria-hidden="true" weight="regular" {...applyStyles(styles.icon)} />
      )}
      {text}
    </Badge>
  );
}
