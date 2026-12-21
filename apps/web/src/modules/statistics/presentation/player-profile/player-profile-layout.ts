import * as stylex from "@stylexjs/stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";

export const profileLayout = stylex.create({
  panel: {
    minWidth: 0,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    borderRadius: "var(--corner-xl)",
    padding: { default: "0.875rem", "@container (min-width: 44rem)": "1.125rem" },
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    columnGap: "0.75rem",
    rowGap: "0.375rem",
  },
  title: { fontSize: "var(--text-base)" },
  charts: {
    display: "grid",
    gap: "0.75rem",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      "@container (min-width: 50rem)": "minmax(0, 1.9fr) minmax(0, 1fr)",
    },
  },
});
