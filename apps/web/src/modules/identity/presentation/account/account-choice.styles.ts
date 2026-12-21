import * as stylex from "@stylexjs/stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";

const narrow = "@container (max-width: 26rem)";
const tiny = "@container (max-width: 20rem)";

export const choiceStyles = stylex.create({
  panel: { containerType: "inline-size", minWidth: 0 },
  grid: {
    gridTemplateColumns: "repeat(2,minmax(0,1fr))",
    gap: { default: "0.75rem", [narrow]: "0.5rem" },
  },
  tile: {
    minWidth: 0,
    flexDirection: "column",
    alignItems: "stretch",
    justifyContent: "flex-start",
    textAlign: "start",
    paddingTop: { default: "0.75rem", [narrow]: "0.5rem" },
    paddingBottom: { default: "0.75rem", [narrow]: "0.5rem" },
    paddingLeft: { default: "0.75rem", [narrow]: "0.5rem" },
    paddingRight: { default: "0.75rem", [narrow]: "0.5rem" },
    gap: "0.25rem",
    borderColor: { default: colors.border, ":is([data-checked])": colors.primary },
    backgroundColor: {
      default: colors.surface,
      ":hover": colors.muted,
      ":is([data-checked])": "color-mix(in oklab, var(--primary) 6%, var(--background))",
      ":is([data-checked]):hover": "color-mix(in oklab, var(--primary) 9%, var(--background))",
    },
  },
  name: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.25rem",
    marginTop: { default: "0.5rem", [narrow]: "0.25rem" },
    overflowWrap: "anywhere",
  },
  sectionTitle: {
    letterSpacing: "normal",
    fontWeight: 600,
    fontSize: { default: "var(--text-lg)", [narrow]: "var(--text-base)" },
  },
  title: { fontWeight: 600, fontSize: { default: "var(--typo-body-size)", [narrow]: "0.8125rem" } },
  indicator: {
    flexShrink: 0,
    width: { default: "1.25rem", [tiny]: "1rem" },
    height: "auto",
    color: colors.mutedForeground,
  },
  miniature: {
    display: "block",
    width: "100%",
    height: "auto",
    borderRadius: "var(--corner-md)",
    backgroundColor: colors.background,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
  },
  highlight: { color: colors.primary },
});
