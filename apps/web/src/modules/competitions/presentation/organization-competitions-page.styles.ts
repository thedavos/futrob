import * as stylex from "@stylexjs/stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";

/** Shared geometry for the organization competitions index and its loading skeleton. */
export const styles = stylex.create({
  main: {
    width: "100%",
    minWidth: 0,
  },
  body: {
    marginTop: "1rem",
    display: "flex",
    flexDirection: "column",
    gap: "1.25rem",
  },
  controls: {
    display: "flex",
    flexDirection: "column",
    gap: "1rem",
    minWidth: 0,
  },
  tabsList: {
    display: { default: "grid", [media.sm]: "inline-flex" },
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    width: { default: "100%", [media.sm]: "fit-content" },
    height: "auto",
  },
  tabsTrigger: {
    minWidth: "var(--control-height-touch)",
    minHeight: "var(--control-height-touch)",
  },
  card: {
    display: "flex",
    minWidth: 0,
    flexDirection: "column",
  },
  cardContent: {
    padding: 0,
  },
  desktopOnly: {
    display: {
      default: "none",
      [media.md]: "block",
    },
    minWidth: 0,
  },
  mobileOnly: {
    display: {
      default: "block",
      [media.md]: "none",
    },
    minWidth: 0,
  },
  bodyCell: {
    height: "auto",
    paddingBlock: "1rem",
  },
  alignCenter: {
    textAlign: "center",
  },
  identity: {
    display: "flex",
    alignItems: "center",
    minWidth: 0,
    gap: "0.75rem",
  },
  cover: {
    display: "block",
    width: "2.5rem",
    height: "2.5rem",
    flexShrink: 0,
    objectFit: "contain",
  },
  trophy: {
    flexShrink: 0,
    color: colors.primary,
  },
  copy: {
    display: "flex",
    minWidth: 0,
    flexGrow: 1,
    flexDirection: "column",
    gap: "0.125rem",
  },
  nameLink: {
    display: "block",
    maxWidth: "100%",
    overflow: "hidden",
    color: colors.foreground,
    fontWeight: 600,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    textDecorationLine: {
      default: "none",
      ":hover": "underline",
    },
  },
  subtitle: {
    overflow: "hidden",
    color: colors.mutedForeground,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  badge: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.375rem",
  },
  dot: {
    width: "0.375rem",
    height: "0.375rem",
    flexShrink: 0,
    borderRadius: "var(--corner-full)",
    backgroundColor: "currentColor",
  },
  capacityValue: {
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  },
  missing: {
    color: colors.mutedForeground,
  },
  mobileList: {
    margin: 0,
    padding: 0,
    listStyleType: "none",
  },
  mobileItem: {
    display: "flex",
    flexDirection: "column",
    gap: "0.625rem",
    paddingInline: "1rem",
    paddingBlock: "0.875rem",
    borderTopWidth: {
      default: 1,
      ":first-child": 0,
    },
    borderTopStyle: "solid",
    borderTopColor: colors.borderSubtle,
    minWidth: 0,
  },
  mobileTop: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.75rem",
    minWidth: 0,
  },
  mobileMeta: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.5rem 0.75rem",
    minWidth: 0,
  },
  mobileMetaPair: {
    display: "inline-flex",
    alignItems: "center",
    gap: "0.25rem",
    fontVariantNumeric: "tabular-nums",
  },
  nameBone: {
    width: "min(14rem, 100%)",
    height: "1.125rem",
  },
  metaBone: {
    width: "min(7rem, 70%)",
    height: "0.75rem",
  },
  coverBone: {
    width: "2.5rem",
    height: "2.5rem",
    flexShrink: 0,
    borderRadius: "var(--corner-md)",
  },
  badgeBone: {
    width: "6.5rem",
    height: "1.5rem",
    flexShrink: 0,
    borderRadius: "var(--corner-full)",
  },
  capacityBone: {
    width: "3.5rem",
    height: "1rem",
    marginInlineStart: "auto",
  },
  startBone: {
    width: "5.5rem",
    height: "1rem",
  },
  actionBone: {
    width: "2rem",
    height: "2rem",
    marginInline: "auto",
    borderRadius: "var(--corner-md)",
  },
});
