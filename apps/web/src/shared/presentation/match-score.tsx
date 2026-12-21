import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, elevation, motion, Score } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";

const styles = stylex.create({
  marker: {
    display: "inline-flex",
    justifyContent: "center",
    alignItems: "center",
    flexShrink: 0,
    backgroundColor: colors.muted,
    borderRadius: "var(--corner-lg)",
    color: colors.foreground,
    fontWeight: 600,
    lineHeight: 1.15,
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
    gap: "0.375rem",
  },
  inline: {
    fontSize: "var(--text-base)",
    paddingBlock: "0.1875rem",
    paddingInline: "0.4375rem",
    borderRadius: "var(--corner-md)",
    gap: "0.25rem",
  },
  compact: {
    fontSize: "var(--text-xl)",
    paddingBlock: "0.3125rem",
    paddingInline: "0.625rem",
    minWidth: "4.5rem",
  },
  detail: {
    fontSize: {
      default: "var(--text-2xl)",
      "@container (min-width: 32rem)": "var(--text-3xl)",
      "@container (max-width: 20rem)": "var(--text-xl)",
    },
    paddingBlock: "0.375rem",
    paddingInline: { default: "0.5rem", "@container (min-width: 32rem)": "0.875rem" },
    gap: { default: "0.375rem", "@container (min-width: 32rem)": "0.625rem" },
  },
  fixture: {
    fontSize: "var(--text-sm)",
    paddingBlock: "0.3125rem",
    paddingInline: "0.5rem",
    borderRadius: "var(--corner-md)",
    backgroundColor: colors.surface,
  },
  digit: { fontVariantNumeric: "tabular-nums" },
  leader: { color: colors.primary, fontWeight: 700 },
  separator: { color: colors.mutedForeground },
  bracket: {
    display: "inline-grid",
    placeItems: "center",
    minWidth: "1.5rem",
    minHeight: "1.5rem",
    paddingInline: "0.1875rem",
    fontSize: "var(--text-base)",
    borderRadius: "var(--corner-sm)",
    backgroundColor: "color-mix(in oklab, var(--background) 55%, transparent)",
  },
  winner: { backgroundColor: colors.accent },
});

type Size = "inline" | "compact" | "detail" | "fixture";

// Kickoff, VS and a confirmed score occupy the same space. The caller owns the match state.
export function MatchMarker({
  children,
  size,
  enter,
  outcome,
}: {
  readonly children: ReactNode;
  readonly size: Size;
  readonly enter?: boolean;
  readonly outcome?: string;
}) {
  return (
    <Score
      as="span"
      align="center"
      data-match-score={outcome !== undefined ? "" : undefined}
      data-match-outcome={outcome === "unknown" ? undefined : outcome}
      className={[
        styles.marker,
        styles[size],
        size === "detail" && elevation.md,
        enter && motion.score,
      ]}
    >
      {children}
    </Score>
  );
}

export function MatchDigit({
  side,
  lead,
  children,
  bracket = false,
}: {
  readonly side: "home" | "away";
  readonly lead: boolean;
  readonly children: ReactNode;
  readonly bracket?: boolean;
}) {
  return (
    <span
      data-score-digit={side}
      data-score-lead={lead ? side : undefined}
      {...applyStyles(
        styles.digit,
        bracket && styles.bracket,
        bracket && lead && styles.winner,
        lead && styles.leader,
      )}
    >
      {children}
    </span>
  );
}

export function MatchScore({
  home,
  away,
  size,
  outcome,
  separator = "–",
  enter,
  leader,
}: {
  readonly home: number;
  readonly away: number;
  readonly leader?: "home" | "away" | "draw" | null;
  readonly size: Size;
  readonly outcome?: string;
  readonly separator?: string;
  readonly enter?: boolean;
}) {
  return (
    <MatchMarker size={size} outcome={outcome} enter={enter}>
      <MatchDigit side="home" lead={leader === undefined ? home > away : leader === "home"}>
        {home}
      </MatchDigit>
      <span {...applyStyles(styles.separator)}>{separator}</span>
      <MatchDigit side="away" lead={leader === undefined ? away > home : leader === "away"}>
        {away}
      </MatchDigit>
    </MatchMarker>
  );
}
