import * as stylex from "@stylexjs/stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";

const narrow = "@container (max-width: 26rem)";
const tiny = "@container (max-width: 20rem)";

export const styles = stylex.create({
  heading: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: "0.5rem",
    marginBottom: "0.75rem",
  },
  status: { display: "flex", alignItems: "center", gap: "0.375rem" },
  saved: { color: colors.approved },
  rowLabel: {
    letterSpacing: "normal",
    fontWeight: 600,
    fontSize: { default: "0.9375rem", [narrow]: "var(--typo-body-size)" },
  },
  notices: { marginInlineEnd: "0.375rem" },
  icon: { color: colors.mutedForeground, display: { default: "block", [tiny]: "none" } },
  language: {
    width: { default: "9.25rem", [narrow]: "7.5rem", [tiny]: "6.5rem" },
    minHeight: "var(--control-height-touch)",
  },
  order: {
    display: "flex",
    listStyle: "none",
    flexWrap: "wrap",
    padding: 0,
    margin: 0,
    paddingTop: "0.875rem",
    paddingBottom: "0.25rem",
    alignItems: "center",
    justifyContent: "center",
    gap: { default: "0.75rem", [narrow]: "0.375rem" },
    color: colors.mutedForeground,
  },
  item: { display: "flex", alignItems: "center", gap: { default: "0.5rem", [narrow]: "0.25rem" } },
  orderIcon: { display: { default: "block", [narrow]: "none" } },
  arrow: { color: colors.mutedForeground, marginInlineEnd: { default: "0.25rem", [narrow]: 0 } },
  highlight: { color: colors.primary },
});
