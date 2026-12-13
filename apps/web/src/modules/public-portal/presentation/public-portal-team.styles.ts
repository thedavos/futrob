import * as stylex from "@stylexjs/stylex";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";

export const teamStyles = stylex.create({
  stack: {
    display: "flex",
    flexDirection: "column",
    gap: space.s6,
    minWidth: 0,
  },
  back: {
    display: "inline-flex",
    minHeight: "2.75rem",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: "0.25rem",
  },
  identity: {
    flexDirection: { default: "row", "@container (max-width: 16rem)": "column" },
    display: "flex",
    alignItems: "center",
    gap: space.s4,
    minWidth: 0,
  },
  crest: {
    width: { default: "3.5rem", [media.md]: "4.5rem" },
    height: { default: "3.5rem", [media.md]: "4.5rem" },
    flexShrink: 0,
  },
  name: {
    overflowWrap: "anywhere",
    minWidth: 0,
  },
  columns: {
    display: "grid",
    gap: space.s6,
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [media.md]: "minmax(0, 3fr) minmax(0, 2fr)",
    },
  },
  section: {
    display: "flex",
    flexDirection: "column",
    gap: space.s3,
    minWidth: 0,
  },
  list: {
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
    margin: 0,
    padding: 0,
    listStyle: "none",
  },
  standing: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s3,
    padding: space.s4,
    borderRadius: "var(--corner-lg)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.borderSubtle,
    backgroundColor: colors.surface,
  },
  standingLabel: {
    display: "flex",
    flexDirection: "column",
    gap: "0.25rem",
    minWidth: 0,
  },
  standingFigures: {
    flexWrap: "wrap",
    display: "flex",
    alignItems: "center",
    gap: space.s3,
    fontVariantNumeric: "tabular-nums",
  },
  points: {
    textAlign: "end",
    fontWeight: "var(--font-weight-bold)",
    color: colors.foreground,
  },
  player: {
    display: "flex",
    minHeight: "2.75rem",
    alignItems: "center",
    gap: space.s3,
    paddingInline: space.s3,
    borderRadius: "var(--corner-md)",
    backgroundColor: colors.surface,
    overflowWrap: "anywhere",
  },
  crestBone: {
    borderRadius: "var(--corner-full)",
  },
  nameBone: {
    width: "12rem",
    maxWidth: "100%",
    height: "2rem",
  },
  blockBone: {
    height: "8rem",
    borderRadius: "var(--corner-lg)",
  },
  playerIcon: {
    flexShrink: 0,
    color: colors.mutedForeground,
  },
});
