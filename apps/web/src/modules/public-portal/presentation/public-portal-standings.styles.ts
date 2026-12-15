import * as stylex from "@stylexjs/stylex";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";

export const standingsStyles = stylex.create({
  kpiSection: { containerType: "inline-size", containerName: "standings-summary" },
  kpiGrid: {
    display: "grid",
    gridTemplateColumns: {
      default: "repeat(2, minmax(0, 1fr))",
      "@container standings-summary (max-width: 17rem)": "minmax(0, 1fr)",
      [media.lg]: "repeat(4, minmax(0, 1fr))",
    },
    columnGap: { default: space.s2, [media.sm]: space.s4 },
    rowGap: { default: space.s2, [media.sm]: space.s4 },
  },
  groupKpis: {
    gridTemplateColumns: {
      default: "repeat(2, minmax(0, 1fr))",
      "@container standings-summary (max-width: 17rem)": "minmax(0, 1fr)",
      [media.md]: "repeat(3, minmax(0, 1fr))",
    },
  },
  empty: {
    display: "grid",
    gridTemplateColumns: {
      default: "4.375rem minmax(0, 1fr)",
      [media.sm]: "4.375rem minmax(0, 1fr) auto",
    },
    columnGap: space.s3,
    alignItems: "center",
  },
  podium: {
    width: "100%",
    aspectRatio: "1",
    objectFit: "contain",
  },
  emptyCopy: {
    alignItems: "flex-start",
    gap: space.s1,
  },
  calendarLink: {
    gridColumnStart: { default: 2, [media.sm]: 3 },
    justifySelf: "start",
    display: "inline-flex",
    alignItems: "center",
    gap: space.s1,
    minHeight: "var(--control-height-touch)",
    textDecorationLine: { default: "none", ":hover": "underline" },
  },
  /** One stage or group table with its own heading and cut legend (#359). */
  groupTable: {
    scrollMarginTop: "8rem",
    display: "flex",
    flexDirection: "column",
    gap: "0.75rem",
    minWidth: 0,
  },
  stack: {
    display: "flex",
    flexDirection: "column",
    gap: space.s6,
    minWidth: 0,
  },
  section: {
    display: "flex",
    flexDirection: "column",
    gap: space.s4,
    minWidth: 0,
  },
  metaBar: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem 1rem",
  },
  meta: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.375rem 0.75rem",
    margin: 0,
  },
  notes: {
    display: "grid",
    gap: space.s1,
  },
  groupIndex: {
    display: "flex",
    alignItems: "center",
    gap: space.s2,
    overflowX: "auto",
    padding: space.s1,
    scrollMarginTop: "4rem",
  },
  // Keep existing #standings-groups links and pre-hydration keyboard focus usable.
  desktopIndex: {
    display: { default: "none", [media.md]: "flex", ":target": "flex", ":focus-within": "flex" },
  },
  desktopTitle: { display: { default: "none", [media.md]: "inline" } },
  desktopBackLink: { display: { default: "none", [media.md]: "inline-flex" } },
  groupLink: {
    display: "inline-flex",
    alignItems: "center",
    flexShrink: 0,
    minHeight: "2.75rem",
    color: colors.foreground,
    backgroundColor: { default: colors.card, ":hover": colors.muted },
    borderRadius: "var(--corner-md)",
    paddingInline: space.s4,
    textDecorationLine: "none",
  },
  groupHeader: {
    // Give the title its own line above an expanded manual link, including long group names.
    containerType: "inline-size",
    display: { default: "flex", ":has(details[open])": "grid" },
    gridTemplateColumns: "minmax(0, 1fr) auto",
    justifyItems: "end",
    alignItems: { default: "center", ":has(details[open])": "flex-start" },
    gap: space.s2,
  },
  groupTitle: {
    gridColumn: "1 / -1",
    justifySelf: "start",
    marginInlineEnd: "auto",
    minWidth: 0,
    overflowWrap: "anywhere",
    scrollMarginTop: "4rem",
  },
  backLink: {
    flexShrink: 0,
    display: "inline-flex",
    alignItems: "center",
    minHeight: "2.75rem",
    color: colors.primary,
    gap: space.s1,
    textDecorationLine: { default: "none", ":hover": "underline" },
  },
  columnsToggle: {
    display: { default: "inline-flex", [media.md]: "none" },
  },
  more: {
    display: { default: "inline", [stylex.when.ancestor("[open]")]: "none" },
  },
  less: {
    display: { default: "none", [stylex.when.ancestor("[open]")]: "inline" },
  },
  abbr: {
    textDecorationLine: "none",
    cursor: "help",
  },
  secondaryCol: {
    paddingInline: { default: "0.25rem", [media.lg]: "0.75rem" },
    paddingRight: { default: "0.25rem", [media.lg]: "0.75rem" },
    display: { default: "none", [media.md]: "table-cell" },
  },
  formCol: {
    display: { default: "none", [media.sm]: "table-cell" },
  },
  returnRow: {
    outlineStyle: { default: null, ":focus": "solid" },
    outlineWidth: 1,
    outlineColor: colors.primary,
    outlineOffset: -2,
    borderRadius: "var(--corner-md)",
    backgroundColor: {
      default: "transparent",
      ":focus": "color-mix(in oklab, var(--primary) 6%, transparent)",
    },
  },
  rowAboveCut: {
    borderBottomWidth: 1,
    borderBottomStyle: "dashed",
    borderBottomColor: colors.borderStrong,
  },
  cutOnDetails: {
    borderBottomStyle: {
      default: "none",
      [stylex.when.ancestor(":has(details[data-standings-stats]:not([open]))")]: "dashed",
      [media.md]: "dashed",
    },
  },
  positionCell: {
    position: "relative",
    paddingLeft: { default: "0.5rem", [media.lg]: "0.75rem" },
    paddingRight: { default: "0.25rem", [media.lg]: "0.75rem" },
    whiteSpace: "nowrap",
  },
  zoneBar: {
    position: "absolute",
    left: 0,
    top: "0.375rem",
    bottom: "0.375rem",
    width: "0.1875rem",
    borderRadius: "var(--corner-xs)",
    backgroundColor: colors.primary,
  },
  positionValue: {
    color: colors.mutedForeground,
  },
  positionLeader: {
    color: colors.primary,
    fontWeight: "var(--font-weight-semibold)",
  },
  teamCell: {
    paddingInline: { default: "0.25rem", [media.lg]: "0.75rem" },
    paddingRight: { default: "0.25rem", [media.lg]: "0.75rem" },
    minWidth: { default: 0, [media.md]: "10rem" },
    overflowWrap: "anywhere",
  },
  teamWrap: {
    display: "flex",
    alignItems: "center",
    gap: { default: space.s2, [media.md]: space.s3 },
    minWidth: 0,
  },
  crest: {
    width: "1.75rem",
    height: "1.75rem",
    flexShrink: 0,
  },
  teamName: {
    fontWeight: "var(--font-weight-semibold)",
    color: colors.foreground,
  },
  swissDetail: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.25rem 0.5rem",
    marginTop: "0.25rem",
  },
  swissProgress: {
    color: colors.foreground,
  },
  swissFinal: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.25rem",
    color: colors.foreground,
  },
  figure: {
    paddingInline: { default: "0.25rem", [media.lg]: "0.75rem" },
    paddingRight: { default: "0.25rem", [media.lg]: "0.75rem" },
  },
  pointsCell: {
    fontWeight: "var(--font-weight-bold)",
    color: colors.foreground,
  },
  detailRow: {
    display: {
      default: "table-row",
      [stylex.when.ancestor(":has(details[data-standings-stats]:not([open]))")]: "none",
      [media.md]: "none",
    },
  },
  detailCell: {
    backgroundColor: colors.card,
    paddingBlock: space.s1,
  },
  details: {
    display: "grid",
    gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
    margin: 0,
  },
  stat: {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "center",
    gap: space.s1,
    flexWrap: "wrap",
  },
  statLabel: {
    color: colors.mutedForeground,
  },
  statValue: {
    margin: 0,
  },
  legend: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.5rem 1rem",
  },
  legendItem: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.375rem",
    color: colors.mutedForeground,
  },
  legendBar: {
    display: "inline-block",
    width: "0.1875rem",
    height: "0.75rem",
    borderRadius: "var(--corner-xs)",
    backgroundColor: colors.primary,
  },
  legendDash: {
    display: "inline-block",
    width: "0.875rem",
    height: 0,
    borderTopWidth: 1,
    borderTopStyle: "dashed",
    borderTopColor: colors.borderStrong,
  },
  cutNote: {
    color: colors.foreground,
  },
});
