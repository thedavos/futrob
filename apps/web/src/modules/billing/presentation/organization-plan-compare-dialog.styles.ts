import * as stylex from "@stylexjs/stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";

export const styles = stylex.create({
  dialog: {
    maxWidth: { default: "none", [media.md]: "54rem" },
  },
  body: {
    display: "flex",
    flexDirection: "column",
    gap: "1rem",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [media.md]: "repeat(3, minmax(0, 1fr))",
    },
    gap: "1rem",
    alignItems: "stretch",
  },
  planColumn: {
    display: "flex",
    flexDirection: "column",
    gap: "0.875rem",
    padding: "1rem",
    borderRadius: "var(--corner-lg)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    backgroundColor: colors.surface,
    minWidth: 0,
  },
  currentColumn: {
    borderColor: colors.primary,
  },
  columnHeader: {
    display: "flex",
    flexDirection: "column",
    gap: "0.375rem",
  },
  titleRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
  },
  priceRow: {
    display: "flex",
    alignItems: "baseline",
    gap: "0.375rem",
    fontVariantNumeric: "tabular-nums",
  },
  priceAmount: {
    fontSize: "var(--text-2xl)",
    lineHeight: "var(--leading-tight)",
    fontWeight: 700,
    color: colors.foreground,
  },
  highlights: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "flex",
    flexDirection: "column",
    gap: "0.375rem",
  },
  highlightItem: {
    display: "flex",
    alignItems: "flex-start",
    gap: "0.375rem",
  },
  highlightIcon: {
    width: "1rem",
    height: "1rem",
    flexShrink: 0,
    marginTop: "0.125rem",
    color: colors.primary,
  },
  columnFooter: {
    marginTop: "auto",
    paddingTop: "0.25rem",
  },
  fullWidthAction: {
    width: "100%",
  },
  skeletonTitle: {
    height: "1.25rem",
    width: "55%",
  },
  skeletonPrice: {
    height: "1.75rem",
    width: "40%",
  },
  skeletonRow: {
    height: "1rem",
    width: "100%",
  },
  skeletonAction: {
    height: "2.75rem",
    width: "100%",
  },
  footer: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.75rem",
    width: "100%",
  },
  footerLinks: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.75rem",
  },
});
