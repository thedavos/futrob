import * as stylex from "@stylexjs/stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";

const spin = stylex.keyframes({
  to: { transform: "rotate(360deg)" },
});

export const styles = stylex.create({
  setupIdle: {
    position: "relative",
    isolation: "isolate",
    overflow: "hidden",
    display: "flex",
    alignItems: "flex-start",
    flexDirection: "column",
    gap: "1.25rem",
    padding: "clamp(1.25rem, 3.2cqw, 2.125rem)",
    borderStyle: "solid",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: "var(--corner-xl)",
    backgroundColor: colors.card,
  },
  setupCopy: { display: "grid", gap: "0.5rem", maxWidth: "27rem" },
  setupSubtitle: { color: colors.mutedForeground },
  setupStepper: { width: "100%", maxWidth: "22rem" },
  mobileLabels: {
    display: { default: "grid", [media.sm]: "none" },
    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    textAlign: "center",
    marginTop: "0.5rem",
    color: colors.mutedForeground,
    overflowWrap: "anywhere",
  },
  setupGamepad: {
    display: { default: "none", "@container (min-width: 45rem)": "block" },
    position: "absolute",
    right: "6%",
    top: "50%",
    transform: "translateY(-50%) rotate(-12deg)",
    width: "min(27cqw, 17rem)",
    zIndex: -1,
  },
  backdrop: {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    objectFit: "cover",
    opacity: 0.13,
    zIndex: -2,
  },
  setupActive: {
    display: "flex",
    minWidth: 0,
    minHeight: {
      default: "24rem",
      "@container (min-width: 44rem)": "26rem",
    },
    flexDirection: "column",
  },
  setupContentActive: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "flex-start",
    flexGrow: 1,
    gap: "1.5rem",
    minWidth: 0,
    paddingTop: "1.25rem",
    paddingBottom: "1.25rem",
    textAlign: "center",
  },
  setupChrome: {
    display: "flex",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: "0.75rem",
    minWidth: 0,
    maxWidth: "100%",
  },
  setupGamepadCompact: {
    display: "block",
    width: "3.5rem",
    height: "auto",
    flexShrink: 0,
    objectFit: "contain",
  },
  setupBody: {
    display: "grid",
    width: "100%",
    maxWidth: "42rem",
    gap: "1.5rem",
    minWidth: 0,
    textAlign: "start",
  },
  setupFieldset: {
    margin: 0,
    borderWidth: 0,
    padding: 0,
  },
  setupLegend: {
    marginBottom: "0.75rem",
  },
  setupPlatformGrid: {
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [media.sm]: "repeat(3, minmax(0, 1fr))",
      [media.lg]: "repeat(5, minmax(0, 1fr))",
    },
  },
  setupFieldGap: {
    gap: "0.75rem",
  },
  setupActions: {
    display: "flex",
    width: "100%",
    maxWidth: "42rem",
    flexDirection: {
      default: "column",
      [media.sm]: "row-reverse",
    },
    alignItems: {
      default: "stretch",
      [media.sm]: "center",
    },
    justifyContent: {
      default: null,
      [media.sm]: "space-between",
    },
    gap: {
      default: "0.5rem",
      [media.sm]: "1rem",
    },
  },
  setupPrimary: {
    width: {
      default: "100%",
      [media.sm]: "auto",
    },
    minWidth: {
      default: null,
      [media.sm]: "10rem",
    },
  },
  setupSecondary: {
    width: {
      default: "100%",
      [media.sm]: "auto",
    },
  },
  spinner: {
    animationName: spin,
    animationDuration: "0.8s",
    animationIterationCount: "infinite",
    animationTimingFunction: "linear",
  },
});
