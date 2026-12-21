import * as stylex from "@stylexjs/stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
export const monthStyles = stylex.create({
  layout: {
    display: "grid",
    alignItems: "start",
    gridTemplateColumns: {
      default: "minmax(0,1fr)",
      [media.md]: "minmax(21.25rem, 34%) minmax(0,1fr)",
    },
    gap: "1.5rem",
  },
  month: {
    marginInline: { default: "clamp(-1.5rem, calc((100% - 20.25rem) / 2), 0px)", [media.sm]: 0 },

    padding: { default: "0.5rem", "@media (max-width: 20.249rem)": "0.375rem", [media.sm]: "1rem" },
    backgroundColor: colors.surface,
    borderRadius: "var(--corner-lg)",
  },
  toolbar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: "0.5rem",
  },
  grid: {
    listStyle: "none",
    margin: 0,
    padding: 0,
    display: "grid",
    gridTemplateColumns: "repeat(7,minmax(0,1fr))",
    textAlign: "center",
  },
  weekday: { paddingBlock: "0.375rem", textTransform: "capitalize" },
  cell: {
    display: "grid",
    alignItems: "center",
    minHeight: "var(--control-height)",
    fontSize: "var(--text-sm)",
    color: colors.mutedForeground,
    borderRadius: "var(--corner-md)",
    fontVariantNumeric: "tabular-nums",
  },
  today: { outlineWidth: 1, outlineStyle: "solid", outlineColor: colors.primary, outlineOffset: 1 },
  day: {
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    alignItems: "center",
    gap: "0.25rem",
    height: "100%",
    backgroundColor: { default: colors.surfaceRaised, ":hover": colors.mutedActive },
    color: colors.foreground,
    cursor: "pointer",
    borderRadius: "var(--corner-md)",
  },
  dot: { width: 5, height: 5, borderRadius: "50%", backgroundColor: colors.primary },
  selected: {
    backgroundColor: { default: colors.primary, ":hover": colors.primaryHover },
    color: colors.primaryForeground,
  },
  selectedDot: { backgroundColor: colors.primaryForeground },
  legend: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    marginTop: "0.75rem",
    paddingTop: "0.75rem",
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: colors.border,
  },
  detail: { display: "flex", flexDirection: "column", gap: "1rem", alignItems: "flex-start" },
});
