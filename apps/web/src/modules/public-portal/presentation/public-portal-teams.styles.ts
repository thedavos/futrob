import * as stylex from "@stylexjs/stylex";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";

// Align the mobile record and subsequent table labels under the club name.
const nameInset = "calc(2.25rem + 0.625rem)";

export const teamsStyles = stylex.create({
  section: { display: "flex", flexDirection: "column", gap: space.s4, minWidth: 0 },
  list: { margin: 0, padding: 0, listStyle: "none" },
  team: {
    paddingTop: { default: space.s3, ":first-child": 0 },
    paddingBottom: { default: space.s3, ":last-child": 0 },
    borderTopWidth: { default: 1, ":first-child": 0 },
    borderTopColor: colors.border,
    borderTopStyle: "solid",
  },
  returnTeam: {
    // Inset the ring from neighbouring dividers without moving the club or its stats.
    marginInline: "-0.375rem",
    paddingInline: "0.375rem",
    marginTop: { default: 0, ":first-child": "-0.375rem" },
    marginBottom: { default: 0, ":last-child": "-0.375rem" },
    paddingTop: { default: space.s3, ":first-child": "0.375rem" },
    paddingBottom: { default: space.s3, ":last-child": "0.375rem" },
    borderRadius: { default: 0, ":focus": "var(--corner-md)" },
    outlineStyle: { default: null, ":focus": "solid" },
    outlineColor: colors.primary,
    outlineWidth: 1,
    outlineOffset: -1,
    backgroundColor: {
      default: "transparent",
      ":focus": "color-mix(in oklab, var(--primary) 6%, transparent)",
    },
  },
  row: {
    display: "grid",
    alignItems: "center",
    gridTemplateColumns: {
      default: "minmax(0, 1fr) auto auto",
      [media.lg]: "minmax(0, 1fr) 16rem 8rem 9rem",
    },
    columnGap: { default: space.s2, [media.lg]: space.s5 },
    rowGap: space.s1,
    fontVariantNumeric: "tabular-nums",
  },
  additional: {
    marginTop: space.s3,
    paddingTop: space.s3,
    borderTopWidth: 1,
    borderTopStyle: "dashed",
    borderTopColor: colors.border,
  },
  inset: { paddingInlineStart: nameInset, minWidth: 0 },
  identity: {
    display: "flex",
    alignItems: "center",
    gap: "0.625rem",
    minWidth: 0,
    minHeight: "var(--control-height-touch)",
    justifySelf: "start",
    maxWidth: "100%",
  },
  copy: { minWidth: 0, overflowWrap: "anywhere" },
  name: { display: "flex", alignItems: "center", gap: space.s1, minWidth: 0 },
  teamName: { minWidth: 0, overflowWrap: "anywhere", fontSize: "var(--text-base)" },
  crest: { width: "2.25rem", height: "2.25rem", flexShrink: 0 },
  caret: { color: colors.mutedForeground, flexShrink: 0 },
  points: {
    gridRow: "1",
    gridColumn: { default: "2", [media.lg]: "3" },
  },
  record: {
    gridColumn: { default: "1 / -1", [media.lg]: "2" },
    gridRow: { default: "2", [media.lg]: "1" },
    paddingInlineStart: { default: nameInset, [media.lg]: 0 },
    minWidth: 0,
  },
  calendarLink: {
    gridColumn: "-2",
    gridRow: "1",
    justifySelf: "end",
    minWidth: "var(--control-height-touch)",
    textDecorationLine: "none",
  },
  calendarLabel: {
    minWidth: "2.125rem",
    justifyContent: "center",
    paddingInline: { default: 0, [media.lg]: "0.625rem" },
    borderColor: colors.border,
  },
  calendarText: { display: { default: "none", [media.lg]: "inline" } },
});
