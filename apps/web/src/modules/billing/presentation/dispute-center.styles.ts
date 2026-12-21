import * as stylex from "@stylexjs/stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
const small = "@container (width < 41rem)";
export const ui = stylex.create({
  grid: {
    display: "grid",
    alignItems: "center",
    gridTemplateColumns: {
      default: "minmax(0,1fr) 8rem 8rem 11.5rem 1.25rem",
      [small]: "minmax(0,1fr) auto 1rem",
    },
    gap: { default: "0.75rem", [small]: "0.375rem" },
    paddingInline: { default: "0.5rem", [small]: "0.25rem" },
  },
  headings: { display: { default: "grid", [small]: "none" } },
  summary: { display: "grid", minWidth: 0, gap: "0.125rem" },
  right: { justifySelf: "end", textAlign: "end", fontVariantNumeric: "tabular-nums" },
  status: {
    justifySelf: "start",
    gridRow: { default: "auto", [small]: "2" },
    gridColumn: { default: "auto", [small]: "1" },
  },
  deadline: {
    display: "flex",
    alignItems: "center",
    gap: "0.25rem",
    gridRow: { default: "auto", [small]: "2" },
    gridColumn: { default: "auto", [small]: "2 / 4" },
    justifySelf: "end",
    textAlign: "end",
  },
  heading: { display: "flex", gap: "0.5rem", alignItems: "center", paddingBlock: "0.625rem" },
  icon: { color: colors.mutedForeground, justifySelf: "end" },
  urgent: { color: colors.warning },
  expired: { color: colors.destructive },
  sent: { color: colors.success },
  amount: { whiteSpace: "nowrap" },
  mark: {
    display: { default: "grid", [small]: "none" },
    placeItems: "center",
    width: "2rem",
    height: "2rem",
    backgroundColor: colors.secondary,
    borderRadius: "var(--corner-md)",
    flexShrink: 0,
    color: colors.mutedForeground,
  },
  paper: {
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    maxHeight: "24rem",
    overflowY: "auto",
    backgroundColor: colors.background,
    borderRadius: "var(--corner-md)",
    padding: "0.875rem",
  },
  pair: { display: "flex", flexDirection: "row", alignItems: "flex-start", gap: "0.625rem" },
  buttons: { display: "flex", gap: "0.5rem", flexWrap: "wrap", justifyContent: "end" },
});
