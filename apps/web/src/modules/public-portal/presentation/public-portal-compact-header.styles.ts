import * as stylex from "@stylexjs/stylex";
import { colors, space } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";

// One heading and one progress bar across breakpoints, including before hydration.
export const compactHeader = stylex.create({
  identity: {
    position: "relative",
    paddingInlineEnd: { default: 0, [media.maxSm]: "2.5rem" },
  },
  artwork: {
    maxWidth: { default: null, [media.maxSm]: "2.75rem" },
    maxHeight: { default: null, [media.maxSm]: "2.75rem" },
  },
  copy: {
    flexDirection: { default: "column", [media.maxSm]: "row" },
    flexWrap: { default: "nowrap", [media.maxSm]: "wrap" },
    alignItems: { default: "stretch", [media.maxSm]: "center" },
    rowGap: { default: space.s2, [media.maxSm]: space.s1 },
  },
  titleRow: { display: { default: "flex", [media.maxSm]: "contents" } },
  title: {
    flexBasis: { default: "auto", [media.maxSm]: "100%" },
    fontSize: { default: "var(--text-2xl)", [media.maxSm]: "var(--typo-heading-size)" },
  },
  platform: { order: { default: 0, [media.maxSm]: 1 } },
  champion: { order: { default: 0, [media.maxSm]: 2 } },
  toggle: {
    display: { default: "none", [media.maxSm]: "block" },
    position: "absolute",
    inset: 0,
  },
  trigger: {
    display: "flex",
    height: "100%",
    alignItems: "center",
    justifyContent: "flex-end",
    minHeight: "var(--control-height-touch)",
    cursor: "pointer",
    listStyle: "none",
    borderRadius: "var(--corner-md)",
    "::-webkit-details-marker": { display: "none" },
  },
  caret: {
    width: "2rem",
    height: "2rem",
    padding: space.s2,
    borderRadius: "var(--corner-full)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.border,
    backgroundColor: colors.surface,
    rotate: { default: "0deg", [stylex.when.ancestor("[open]")]: "180deg" },
  },
  details: {
    display: {
      default: "grid",
      [media.maxSm]: {
        default: "grid",
        [stylex.when.ancestor(":not(:has(details[open]))")]: "none",
      },
    },
  },
});
