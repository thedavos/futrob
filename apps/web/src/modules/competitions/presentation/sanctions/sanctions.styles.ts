import * as stylex from "@stylexjs/stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";

export const styles = stylex.create({
  emptyTeam: {
    display: "grid",
    alignItems: "center",
    gap: "0.25rem 0.75rem",
    gridTemplateColumns: {
      default: "auto auto 1fr",
      "@container (max-width: 38rem)": "auto minmax(0,1fr)",
    },
    backgroundColor: colors.card,
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    borderRadius: "var(--corner-lg)",
    padding: "0.875rem 1rem",
  },
  emptyMessage: { gridColumn: { default: "auto", "@container (max-width: 38rem)": "2" } },
  section: {
    display: "grid",
    minWidth: 0,
    gap: "0.75rem",
  },
  rowActions: {
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: "0.5rem",
  },
  loadingRegion: {
    minWidth: 0,
  },
  sectionHeader: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.75rem",
  },
  imposeSkeleton: {
    width: "8.5rem",
    maxWidth: "100%",
    height: "var(--control-height)",
    borderRadius: "var(--corner-md)",
  },
  boneType: {
    width: "8rem",
    maxWidth: "100%",
    height: "1rem",
  },
  boneDetail: {
    width: "4.5rem",
    maxWidth: "70%",
    height: "0.75rem",
  },
  boneTarget: {
    width: "7.5rem",
    maxWidth: "100%",
    height: "1rem",
  },
  boneTeam: {
    width: "10rem",
    maxWidth: "100%",
    height: "0.75rem",
  },
  boneReason: {
    width: "16rem",
    maxWidth: "100%",
    height: "1rem",
  },
  boneDate: {
    width: "7.5rem",
    height: "1rem",
  },
  boneBadge: {
    width: "4.5rem",
    height: "1.25rem",
    borderRadius: "var(--corner-sm)",
  },
  stack: {
    display: "grid",
    gap: "0.25rem",
    minWidth: 0,
  },
  badges: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.375rem",
  },
  table: {
    minWidth: "48rem",
  },
  reason: {
    maxWidth: "28rem",
    overflowWrap: "anywhere",
  },
  dialogFields: {
    display: "grid",
    gap: "1rem",
    paddingBlock: "1rem",
  },
  fieldRow: {
    display: "grid",
    gap: "1rem",
    gridTemplateColumns: { default: "1fr", [media.sm]: "1fr 1fr" },
  },
});
