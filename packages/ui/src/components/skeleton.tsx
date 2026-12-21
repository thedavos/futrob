import * as React from "react";
import * as stylex from "@stylexjs/stylex";

import { applyProps, applyStyles, type HostClassName } from "#styles/apply";
import { colors } from "#styles/tokens.stylex";
import { vis } from "#styles/sr-only";
import { motion } from "#styles/motion";
import { media } from "#styles/media.stylex";
import { typography } from "#styles/typography";

const pass = stylex.keyframes({
  "0%, 12%, 100%": { translate: "0 0", opacity: 1 },
  "42%, 48%": { translate: "25px -11px", opacity: 1 },
  "77%": { translate: "50px -1px", opacity: 1 },
  "85%": { translate: "50px -1px", opacity: 0 },
  "86%, 92%": { translate: "0 0", opacity: 0 },
});

const styles = stylex.create({
  status: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.5rem",
    color: colors.mutedForeground,
    maxWidth: "100%",
    verticalAlign: "middle",
  },
  compactLabel: { display: { default: "inline", "@container (max-width: 19rem)": "none" } },
  track: {
    flexShrink: 0,
    width: { default: "2.5rem", [media.sm]: "3.5rem" },
    height: "auto",
    color: colors.primary,
  },
  ball: {
    animationName: { default: pass, [media.reduceMotion]: "none" },
    animationDuration: "2s",
    animationTimingFunction: "ease-in-out",
    animationIterationCount: "infinite",
  },
  base: {
    borderRadius: "var(--corner-md)",
    backgroundColor: "color-mix(in oklab, var(--muted), var(--foreground) 6%)",
    maxWidth: "100%",
  },
});

function Skeleton({
  className,
  style,
  ...props
}: Omit<React.ComponentProps<"div">, "className"> & { className?: HostClassName }) {
  return (
    <div
      aria-hidden="true"
      data-slot="skeleton"
      {...applyProps(className, style, styles.base, motion.pulse)}
      {...props}
    />
  );
}

function LoadingPass() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 64 22"
      width="64"
      height="22"
      fill="none"
      {...applyStyles(styles.track)}
    >
      <g stroke="var(--muted-foreground)" strokeWidth="1.3">
        <path strokeDasharray="3 3" opacity="0.65" d="M7 16L31 5L56 15" />
        <circle cx="6" cy="16" r="3.1" fill="var(--surface)" />
        <circle cx="31" cy="5" r="3.1" fill="var(--surface)" />
        <path d="M50 17l8-2-4-7" stroke="currentColor" />
      </g>
      <circle cx="6" cy="16" r="3.4" fill="currentColor" {...applyStyles(styles.ball)} />
    </svg>
  );
}

/** One status per pending region. The pass itself stays decorative. */
function LoadingIndicator({
  label,
  decorative = false,
  compact = false,
}: {
  readonly label: string;
  /** The containing region already announces this message. */
  readonly decorative?: boolean;
  /** Keep just the pass in narrow headers. The accessible name remains. */
  readonly compact?: boolean;
}) {
  return (
    <span
      data-slot="loading-indicator"
      role={decorative ? undefined : "status"}
      aria-label={decorative || !label ? undefined : label}
      aria-hidden={decorative || undefined}
      {...applyStyles(typography.caption, label ? styles.status : vis.srOnly)}
    >
      {label ? <LoadingPass /> : null}
      {compact ? <span {...applyStyles(styles.compactLabel)}>{label}</span> : label}
    </span>
  );
}

export { Skeleton, LoadingPass, LoadingIndicator };
