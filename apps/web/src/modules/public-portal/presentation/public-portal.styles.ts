import * as stylex from "@stylexjs/stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";

export const styles = stylex.create({
  page: {
    display: "flex",
    minHeight: "100svh",
    flexDirection: "column",
    backgroundColor: colors.background,
    color: colors.foreground,
  },
  container: {
    width: "100%",
    maxWidth: "72rem",
    marginInline: "auto",
    paddingInline: {
      default: "1.25rem",
      [media.sm]: "2rem",
    },
  },
  main: {
    display: "flex",
    flexGrow: 1,
    flexDirection: "column",
    gap: space.s8,
    paddingBlock: space.s8,
  },
  section: {
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
    gap: space.s4,
  },
  list: {
    display: "flex",
    flexDirection: "column",
    margin: 0,
    padding: 0,
    listStyle: "none",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    borderRadius: "var(--corner-lg)",
  },
  listItem: {
    borderTopWidth: { default: 1, ":first-child": 0 },
    borderTopStyle: "solid",
    borderTopColor: colors.border,
  },
  rounds: {
    display: "flex",
    flexDirection: "column",
    gap: space.s8,
  },
  bracket: {
    display: "grid",
    margin: 0,
    padding: 0,
    listStyle: "none",
    gap: space.s4,
    overflowX: "auto",
    gridAutoFlow: {
      default: "row",
      [media.lg]: "column",
    },
    gridAutoColumns: "minmax(min(16rem, 100%), 1fr)",
  },
  bracketEncounter: {
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
    padding: space.s4,
  },
  bracketSide: {
    display: "flex",
    justifyContent: "space-between",
    gap: space.s3,
    overflowWrap: "anywhere",
  },
  wideOnly: {
    display: {
      default: "none",
      [media.md]: "table-cell",
    },
  },
  headingBone: {
    width: "12rem",
    maxWidth: "100%",
    height: "1.75rem",
  },
  headingBoneSm: {
    width: "7rem",
    maxWidth: "100%",
    height: "1.25rem",
  },
  linkBone: {
    width: "11rem",
    height: "1.25rem",
  },
  whenBone: {
    width: "7.5rem",
    height: "0.875rem",
  },
  teamNameBone: {
    width: "8rem",
    maxWidth: "100%",
    height: "1rem",
  },
  scoreBone: {
    width: "2.5rem",
    height: "1.25rem",
  },
  tableSkeleton: {
    overflowX: "hidden",
  },
  tableCellBone: {
    height: "auto",
    paddingBlock: "0.75rem",
  },
  figureBone: {
    width: "1.75rem",
    height: "1rem",
    marginInlineStart: "auto",
  },
  positionBone: {
    width: "1.5rem",
    height: "1.25rem",
  },
  playerBone: {
    width: "7rem",
    maxWidth: "100%",
    height: "1rem",
  },
  bracketCaptionBone: {
    width: "12rem",
    maxWidth: "100%",
    height: "0.875rem",
  },
  bracketSideBone: {
    width: "9rem",
    maxWidth: "100%",
    height: "1rem",
  },
});
