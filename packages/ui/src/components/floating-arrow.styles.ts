import * as stylex from "@stylexjs/stylex";
import { colors } from "#styles/tokens.stylex";

// Base UI supplies the cross-axis offset and flips the side on collisions.
export const floating = stylex.create({
  arrow: {
    width: 8,
    height: 8,
    rotate: "45deg",
    pointerEvents: "none",
    backgroundColor: colors.popover,
    top: { default: null, ':is([data-side="bottom"])': -4 },
    bottom: { default: null, ':is([data-side="top"])': -4 },
    left: { default: null, ':is([data-side="right"])': -4 },
    right: { default: null, ':is([data-side="left"])': -4 },
    display: { default: "block", ":is([data-uncentered])": "none" },
  },
  enter: {
    transitionProperty: "opacity, scale",
    transitionTimingFunction: "var(--ease-emphasized)",
    opacity: { default: 1, ":is([data-starting-style],[data-ending-style])": 0 },
    scale: { default: 1, ":is([data-starting-style],[data-ending-style])": 0.98 },
  },
});
