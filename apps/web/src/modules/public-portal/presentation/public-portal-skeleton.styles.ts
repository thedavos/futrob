import * as stylex from "@stylexjs/stylex";
import { space } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";

export const boneStyles = stylex.create({
  timeZoneBone: {
    width: "10rem",
    height: "1rem",
  },
  titleBone: {
    width: "16rem",
    maxWidth: "100%",
    height: "2rem",
  },
  badgeBone: {
    width: "5rem",
    height: "1.375rem",
    borderRadius: "var(--corner-sm)",
  },
  factsBone: {
    width: "22rem",
    maxWidth: "100%",
    height: "1rem",
  },
  kpiCard: {
    width: "100%",
    height: "7rem",
    borderRadius: "var(--corner-lg)",
  },
  coverSummaryBone: {
    width: "100%",
    height: "12rem",
    borderRadius: "var(--corner-xl)",
  },
  coverHeroBone: {
    width: "100%",
    height: "22rem",
    borderRadius: "var(--corner-xl)",
  },
  calendarSummary: {
    width: "100%",
    height: { default: "16.5rem", [media.md]: "12.5rem" },
    borderRadius: "var(--corner-xl)",
  },
  toolbarRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.s3,
  },
  toolbarPillBone: {
    width: "12rem",
    height: "var(--control-height)",
    borderRadius: "var(--corner-lg)",
  },
  toolbarFilterBone: {
    width: "11rem",
    height: "var(--control-height-dense)",
    borderRadius: "var(--corner-md)",
  },
  ruleStage: { width: "100%", height: "14rem", borderRadius: "var(--corner-lg)" },
  calendarBone: {
    width: { default: "2.75rem", [media.lg]: "7rem" },
    height: "2.125rem",
  },
  crestBone: {
    width: "2.25rem",
    height: "2.25rem",
    borderRadius: "var(--corner-full)",
    flexShrink: 0,
  },
  subLineBone: {
    width: "10rem",
    height: "0.875rem",
  },
});
