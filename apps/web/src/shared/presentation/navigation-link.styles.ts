import * as stylex from "@stylexjs/stylex";
import { media } from "@futrob/ui/styles/media.stylex";

/** Standalone navigation links. Running text keeps its natural line height. */
export const navigationLink = stylex.create({
  target: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    minWidth: "var(--control-height-touch)",
    minHeight: {
      default: "var(--control-height-dense)",
      [media.denseTouch]: "var(--control-height-touch)",
    },
  },
});
