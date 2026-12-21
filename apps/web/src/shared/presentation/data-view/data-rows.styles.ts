import * as stylex from "@stylexjs/stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";

// Keep the header and the disclosed facts on the same surface. Each view owns its columns.
export const dataRows = stylex.create({
  expanded: {
    backgroundColor: { default: colors.surface, ":hover": colors.surface },
    borderBottomColor: "transparent",
  },
  detail: {
    backgroundColor: { default: colors.surface, ":hover": colors.surface },
  },
  accent: { color: colors.primary },
  rank: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "0.1875rem",
    minWidth: "1.5rem",
    minHeight: "1.5rem",
    fontWeight: 600,
    fontVariantNumeric: "tabular-nums",
  },
  leader: {
    color: colors.primary,
    backgroundColor: "color-mix(in oklab,var(--primary) 10%,transparent)",
    borderRadius: "var(--corner-md)",
  },
  disclosure: {
    display: "inline-grid",
    placeItems: "center",
    flexShrink: 0,
    width: {
      default: "var(--control-height-dense)",
      [media.denseTouch]: "var(--control-height-touch)",
    },
    minHeight: {
      default: "var(--control-height-dense)",
      [media.denseTouch]: "var(--control-height-touch)",
    },
    backgroundColor: { default: "transparent", ":hover": colors.muted },
    borderWidth: 0,
    padding: 0,
    borderRadius: "var(--corner-md)",
    cursor: "pointer",
    color: {
      default: colors.mutedForeground,
      ":hover": colors.foreground,
      ':is([aria-expanded="true"])': colors.primary,
    },
  },
  compact: {
    minHeight: "var(--control-height-touch)",
    paddingBlock: { default: "0.375rem", [media.denseTouch]: "0.625rem" },
  },
});
