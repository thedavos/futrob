import * as stylex from "@stylexjs/stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";

const small = "@container (width < 21rem)";
export const styles = stylex.create({
  main: {
    width: "100%",
    minWidth: 0,
    containerType: "inline-size",
    display: "grid",
    gridTemplateColumns: "minmax(0,1fr)",
    gap: "1rem",
  },
  back: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.5rem",
    color: colors.mutedForeground,
    justifySelf: "start",
    minHeight: {
      default: "var(--control-height-dense)",
      [media.maxSm]: "var(--control-height-touch)",
    },
  },
  header: { display: "grid", gap: "0.375rem" },
  muted: { color: colors.mutedForeground },
  help: {
    borderTopStyle: "solid",
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: "0.375rem",
  },
  toggle: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    color: { default: colors.mutedForeground, ":hover": colors.foreground },
    minHeight: {
      default: "var(--control-height-dense)",
      [media.maxSm]: "var(--control-height-touch)",
    },
    cursor: "pointer",
    listStyleType: "none",
    borderRadius: "var(--corner-sm)",
    outlineColor: colors.ring,
  },
  caret: {
    marginLeft: "auto",
    transform: { default: null, ":is(details[open] *)": "rotate(180deg)" },
  },
  answer: { paddingBottom: "0.5rem" },
  switchLink: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.375rem",
    minHeight: {
      default: "var(--control-height-dense)",
      [media.maxSm]: "var(--control-height-touch)",
    },
  },
  form: { display: "flex", flexDirection: "column", gap: "1rem", minWidth: 0 },
  control: { position: "relative" },
  input: {
    backgroundColor: colors.background,
    paddingRight: { default: "5.5rem", [small]: "4.25rem" },
  },
  filled: { paddingRight: "2.875rem" },
  action: {
    position: "absolute",
    top: "50%",
    right: 0,
    transform: "translateY(-50%)",
    color: colors.primary,
    paddingInline: "0.75rem",
    gap: "0.375rem",
  },
  pasteIcon: { display: { default: "block", [small]: "none" } },
  recognized: { color: colors.success, display: "flex", alignItems: "center", gap: "0.375rem" },
});
