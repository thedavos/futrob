import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import * as stylex from "@stylexjs/stylex";

const narrow = "@media (max-width: 24rem)";
const spin = stylex.keyframes({ to: { rotate: "360deg" } });

export const styles = stylex.create({
  badge: {
    width: "4.5rem",
    height: "4.5rem",
    borderRadius: "var(--corner-full)",
    display: "grid",
    placeItems: "center",
    backgroundColor: colors.sidebar,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    color: colors.primary,
  },
  badgeWarning: { color: colors.warning },
  badgeDone: { color: colors.success },
  badgeDanger: { color: colors.danger },
  content: {
    width: "min(100%, 24rem)",
    display: "grid",
    gap: "1rem",
    textAlign: "start",
  },
  form: {
    display: "grid",
    gap: "1rem",
  },
  actions: {
    display: "flex",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: "0.5rem",
    flexDirection: { default: "row", [narrow]: "column" },
  },
  touchAction: {
    minHeight: "var(--control-height-touch)",
  },
  error: {
    display: "flex",
    textAlign: "start",
    gap: "0.5rem",
    alignItems: "start",
    color: colors.danger,
    margin: 0,
  },
  warningIcon: { flexShrink: 0, marginTop: "0.125rem" },
  blockers: {
    margin: 0,
    paddingInlineStart: "1.125rem",
    display: "grid",
    gap: "0.375rem",
  },
  spinner: {
    animationName: { default: spin, [media.reduceMotion]: "none" },
    animationDuration: "0.9s",
    animationTimingFunction: "linear",
    animationIterationCount: "infinite",
  },
});
