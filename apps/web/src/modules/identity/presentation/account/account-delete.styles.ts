import * as stylex from "@stylexjs/stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";

const narrow = "@container (max-width: 29rem)";
const touch = "@media (max-width: 47.999rem), (any-pointer: coarse)";
export const styles = stylex.create({
  panel: { containerType: "inline-size", minWidth: 0 },
  density: {
    "--control-height-dense": { default: null, [touch]: "var(--control-height-touch)" },
  },
  hero: {
    position: "relative",
    overflow: "hidden",
    backgroundColor: colors.surface,
    paddingBlock: "1.125rem",
    paddingLeft: "1.125rem",
    paddingRight: {
      default: "9.5rem",
      [narrow]: "4.5rem",
    },
    borderRadius: "var(--corner-xl)",
    marginBottom: "0.5rem",
  },
  pitch: {
    position: "absolute",
    pointerEvents: "none",
    color: colors.primary,
    top: "50%",
    right: { default: "-2.875rem", [narrow]: "-7.5rem" },
    width: "12.5rem",
    height: "13.375rem",
    transform: "translateY(-50%) rotate(-16deg)",
  },
  title: {
    fontSize: { default: "var(--text-lg)", [narrow]: "var(--text-base)" },
    fontWeight: 600,
    letterSpacing: "normal",
  },
  intro: {
    marginTop: "0.375rem",
    textWrap: "pretty",
    fontSize: { default: "var(--text-sm)", [narrow]: "0.8125rem" },
  },
  row: {
    display: "flex",
    alignItems: "flex-start",
    gap: { default: "0.875rem", [narrow]: "0.625rem" },
    paddingBlock: { default: "1.25rem", [narrow]: "1rem" },
  },
  divider: { borderTopWidth: 1, borderTopStyle: "solid", borderTopColor: colors.border },
  symbol: {
    display: "grid",
    placeItems: "center",
    flexShrink: 0,
    width: { default: "2.5rem", [narrow]: "2.125rem" },
    height: { default: "2.5rem", [narrow]: "2.125rem" },
    backgroundColor: colors.surface,
    color: colors.mutedForeground,
    borderRadius: "var(--corner-lg)",
  },
  label: { fontWeight: 600, fontSize: "0.9375rem", letterSpacing: "normal" },
  description: {
    fontSize: { default: "var(--text-sm)", [narrow]: "0.8125rem" },
    marginTop: "0.3125rem",
    textWrap: "pretty",
  },
  actions: {
    display: "flex",
    flexDirection: { default: "row", [narrow]: "column" },
    alignItems: { default: "center", [narrow]: "stretch" },
    justifyContent: "space-between",
    gap: "0.875rem",
    paddingTop: "1.125rem",
  },
  hint: {
    display: "flex",
    alignItems: "flex-start",
    gap: "0.5rem",
    maxWidth: { default: "20rem", [narrow]: "none" },
  },
  lock: { color: colors.mutedForeground, flexShrink: 0, marginTop: "0.125rem" },
  hintText: { fontSize: "0.8125rem", textWrap: "pretty" },
  button: {
    fontSize: "0.8125rem",
    paddingLeft: "0.75rem",
    paddingRight: "0.75rem",
    whiteSpace: "normal",
  },
  error: { color: colors.danger },
  warning: { color: colors.warning },
  blockers: {
    display: "grid",
    gap: "0.375rem",
    listStyle: "none",
    margin: 0,
    padding: 0,
    overflowWrap: "anywhere",
  },
  skeleton: { height: "6rem" },
  retry: { display: "flex", marginTop: "0.75rem" },
});
