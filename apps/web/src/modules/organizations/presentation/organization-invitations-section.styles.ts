import * as stylex from "@stylexjs/stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
export const sectionStyles = stylex.create({
  filters: {
    display: { default: "grid", "@container (min-width: 20rem)": "flex" },
    gridTemplateColumns: "repeat(2,minmax(0,1fr))",
    flexWrap: "wrap",
    gap: "0.125rem",
  },
  filter: {
    borderColor: "transparent",
    paddingInline: { default: "0.45rem", "@container (min-width: 26rem)": "0.875rem" },
    fontSize: {
      default: "var(--typo-caption-size)",
      "@container (min-width: 26rem)": "var(--typo-body-size)",
    },
    color: { default: colors.mutedForeground, ":is([data-checked])": colors.foreground },
    backgroundColor: {
      default: "transparent",
      ":hover": colors.surface,
      ":is([data-checked])": colors.muted,
    },
  },

  table: { display: { default: "block", "@container (min-width: 44rem)": "table" } },
  body: { display: { default: "block", "@container (min-width: 44rem)": "table-row-group" } },
  head: { display: { default: "none", "@container (min-width: 44rem)": "table-header-group" } },
  row: {
    display: { default: "grid", "@container (min-width: 44rem)": "table-row" },
    gridTemplateColumns: "minmax(0,1fr) auto",
    paddingBlock: "0.625rem",
    rowGap: "0.25rem",
  },
  cell: {
    gridColumnStart: 1,
    minWidth: 0,
    height: "auto",
    paddingInline: { default: 0, "@container (min-width: 44rem)": "0.5rem" },
    paddingBlock: { default: 0, "@container (min-width: 44rem)": "0.25rem" },
  },
  meta: {
    gridColumnStart: 1,
    height: "auto",
    minWidth: 0,
    paddingInlineEnd: { default: 0, "@container (min-width: 44rem)": "0.5rem" },
    paddingBlock: { default: 0, "@container (min-width: 44rem)": "0.25rem" },
    paddingInlineStart: { default: "2.625rem", "@container (min-width: 44rem)": "0.5rem" },
    fontSize: "var(--text-xs)",
    color: colors.mutedForeground,
  },
  label: { display: { default: "inline", "@container (min-width: 44rem)": "none" } },
  actions: {
    gridColumnStart: 2,
    gridRowStart: 1,
    gridRowEnd: 5,
    alignSelf: "center",
    textAlign: "end",
    paddingInline: 0,
  },
  icon: {
    display: "grid",
    placeItems: "center",
    borderRadius: "50%",
    backgroundColor: colors.muted,
    color: colors.mutedForeground,
    width: "2rem",
    height: "2rem",
    flexShrink: 0,
  },
  revoke: { color: colors.destructive },
  dialogBody: { display: "flex", flexDirection: "column", gap: "1rem", marginTop: "1rem" },
  more: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.75rem" },
});
