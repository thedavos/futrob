import * as stylex from "@stylexjs/stylex";
import { colors } from "#styles/tokens.stylex";

/**
 * Keyboard focus indicator for controls that do not change their border on focus, or whose
 * checked state already paints a lime border or fill. A 25 % lime halo measures about 2:1 on
 * graphite, below the 3:1 that design.md requires, so these controls use the full-strength
 * ring as a solid outline, like `Button`. Apply it after the component's own styles.
 */
export const focusRing = stylex.create({
  /** Outline with a gap, so a checked control's lime border stays distinguishable. */
  outset: {
    outlineColor: {
      default: colors.ring,
      ':is([aria-invalid="true"])': colors.danger,
    },
    outlineOffset: 2,
    outlineStyle: { default: "none", ":focus-visible": "solid" },
    outlineWidth: 2,
  },
  /** Drawn inside the box, for rows and panels clipped by a scrolling or hidden-overflow parent. */
  inset: {
    outlineColor: colors.ring,
    outlineOffset: -2,
    outlineStyle: { default: "none", ":focus-visible": "solid" },
    outlineWidth: 2,
  },
});
