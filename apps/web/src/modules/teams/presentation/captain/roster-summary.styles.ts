import * as stylex from "@stylexjs/stylex";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";

const mobile = "@container (max-width: 35rem)";
export const styles = stylex.create({
  summary: {
    backgroundColor: colors.card,
    borderRadius: "var(--corner-xl)",
    borderStyle: "solid",
    borderWidth: 1,
    borderColor: colors.border,
    display: "grid",
    gridTemplateColumns: "minmax(0,1fr)",
    gap: { default: space.s5, [mobile]: space.s3 },
    alignItems: "center",
    padding: { default: "1rem 1.25rem", [mobile]: "0.875rem" },
  },
  withClub: {
    gridTemplateColumns: { default: "minmax(0,1fr) minmax(0,1fr)", [mobile]: "minmax(0,1fr)" },
  },
  club: {
    minWidth: 0,
    paddingLeft: { default: space.s5, [mobile]: 0 },
    paddingTop: { default: 0, [mobile]: space.s2 },
    borderLeftWidth: { default: 1, [mobile]: 0 },
    borderLeftStyle: "solid",
    borderLeftColor: colors.border,
    borderTopWidth: { default: 0, [mobile]: 1 },
    borderTopStyle: "solid",
    borderTopColor: colors.border,
  },
});
