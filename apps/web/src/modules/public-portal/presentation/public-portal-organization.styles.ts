import * as stylex from "@stylexjs/stylex";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";

export const organizationStyles = stylex.create({
  hero: {
    flexDirection: { default: "row", "@container (max-width: 16rem)": "column" },
    display: "flex",
    alignItems: "center",
    gap: space.s4,
    paddingBlock: { default: space.s6, [media.md]: space.s8 },
  },
  logoFrame: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: "4.75rem",
    height: "4.75rem",
    padding: space.s2,
    borderRadius: "var(--corner-xl)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    backgroundColor: colors.surface,
    flexShrink: 0,
  },
  heroCopy: {
    display: "flex",
    flexDirection: "column",
    gap: space.s2,
    minWidth: 0,
  },
  name: {
    overflowWrap: "anywhere",
  },
  section: {
    display: "flex",
    flexDirection: "column",
    gap: space.s4,
  },
  grid: {
    display: "grid",
    gap: space.s4,
    margin: 0,
    padding: 0,
    listStyle: "none",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      "@container (min-width: 36rem)": "repeat(2, minmax(0, 1fr))",
      "@container (min-width: 60rem)": "repeat(3, minmax(0, 1fr))",
    },
  },
  card: {
    flexDirection: { default: "row", "@container (max-width: 16rem)": "column" },
    display: "flex",
    height: "100%",
    minHeight: "2.75rem",
    alignItems: "center",
    gap: space.s4,
    padding: space.s4,
    borderRadius: "var(--corner-lg)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: { default: colors.borderSubtle, ":hover": colors.border },
    backgroundColor: { default: colors.surface, ":hover": colors.surfaceRaised },
    color: colors.foreground,
    textDecoration: "none",
  },
  cover: {
    width: "3.5rem",
    height: "3.5rem",
    flexShrink: 0,
    borderRadius: "var(--corner-md)",
    objectFit: "contain",
  },
  coverUpload: {
    objectFit: "cover",
  },
  cardCopy: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: "0.375rem",
    minWidth: 0,
  },
  cardName: {
    overflowWrap: "anywhere",
  },
  loadingRow: {
    display: "flex",
    alignItems: "center",
    gap: space.s4,
  },
  logoBone: {
    width: "4.75rem",
    height: "4.75rem",
    borderRadius: "var(--corner-xl)",
    flexShrink: 0,
  },
  nameBone: {
    width: "14rem",
    maxWidth: "100%",
    height: "2rem",
  },
  cardBone: {
    height: "5.5rem",
    borderRadius: "var(--corner-lg)",
  },
});
