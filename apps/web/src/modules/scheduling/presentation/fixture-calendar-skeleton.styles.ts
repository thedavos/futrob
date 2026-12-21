import * as stylex from "@stylexjs/stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";

/** Bones sized to the matchday toolbar, filters and schedule they reserve. */
export const bones = stylex.create({
  inert: {
    pointerEvents: "none",
  },

  controls: {
    display: { default: "none", [media.sm]: "flex" },
  },
  tabsList: {
    display: "inline-flex",
    width: "fit-content",
    maxWidth: "100%",
    height: {
      default: "var(--control-height-dense)",
      [media.maxSm]: "var(--control-height-touch)",
    },
    alignItems: "center",
    justifyContent: "center",
    gap: 0,
    borderRadius: "var(--corner-lg)",
    backgroundColor: colors.muted,
    padding: 3,
  },
  tab: {
    display: "inline-flex",
    height: "100%",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    gap: "0.375rem",
    paddingInline: "0.5rem",
    paddingBlock: "0.25rem",
    borderRadius: "var(--corner-md)",
    color: colors.mutedForeground,
    whiteSpace: "nowrap",
  },
  tabActive: {
    backgroundColor: colors.background,
    color: colors.foreground,
  },
  tabIcon: {
    display: { default: "none", [media.sm]: "block" },
    width: "1rem",
    height: "1rem",
    flexShrink: 0,
  },
  filter: {
    width: "100%",
    height: {
      default: "var(--control-height-dense)",
      [media.maxSm]: "var(--control-height-touch)",
    },
    borderRadius: "var(--corner-md)",
  },
  group: { display: "grid", gap: "1rem" },
  hero: { width: "100%", height: "8.5rem" },
  strip: { display: "flex", gap: "0.375rem" },
  round: { flex: 1, height: "3rem" },
  row: { height: "3.5rem", width: "100%" },
});
