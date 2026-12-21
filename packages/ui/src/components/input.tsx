import { Input as InputPrimitive } from "@base-ui/react/input";
import * as stylex from "@stylexjs/stylex";

import { applyProps, type HostClassName } from "#styles/apply";
import { colors } from "#styles/tokens.stylex";
import { media } from "#styles/media.stylex";

const styles = stylex.create({
  base: {
    width: "100%",
    minWidth: 0,
    borderRadius: "var(--corner-lg)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: {
      default: "color-mix(in oklab, var(--input) 64%, var(--surface))",
      ":hover": colors.input,
      ":focus": colors.ring,
      ":focus-visible": colors.ring,
      ':is([aria-invalid="true"])': colors.danger,
      ':is([aria-invalid="true"]):focus-visible': colors.danger,
    },
    backgroundColor: {
      default: colors.surface,
      ":disabled": colors.muted,
    },
    paddingInline: "0.75rem",
    fontSize: {
      default: "1rem",
      [media.sm]: "0.875rem",
    },
    lineHeight: {
      default: "1.5rem",
      [media.sm]: "1.25rem",
    },
    // Disabled values stay readable (tertiary on the muted fill) instead of fading with opacity.
    color: {
      default: colors.foreground,
      ":disabled": colors.textTertiary,
    },
    transitionProperty: "background-color, border-color, box-shadow",
    transitionDuration: "var(--duration-fast)",
    transitionTimingFunction: "var(--ease-emphasized)",
    outlineOffset: 2,
    outlineColor: colors.danger,
    outlineWidth: 2,
    outlineStyle: { default: "none", ':is([aria-invalid="true"]):focus-visible': "solid" },
    boxShadow: {
      default: null,
      ":focus-visible": "0 0 0 2px color-mix(in oklab, var(--ring) 25%, transparent)",
      ':is([aria-invalid="true"])': "0 0 0 2px color-mix(in oklab, var(--danger) 15%, transparent)",
    },
    cursor: {
      default: null,
      ":disabled": "not-allowed",
    },
    "::placeholder": {
      color: colors.textTertiary,
    },
  },
  heightDefault: {
    height: "var(--control-height)",
  },
  heightDense: {
    height: {
      default: "var(--control-height-dense)",
      [media.denseTouch]: "var(--control-height-touch)",
    },
  },
});

type InputProps = Omit<InputPrimitive.Props, "className"> & {
  /** A StyleX override wins over the base styles, like `Button` and `SelectTrigger`. */
  className?: HostClassName | InputPrimitive.Props["className"];
  /** Compact desktop/operator mode. Touch layouts stay at the accessible 44px target. */
  dense?: boolean;
};

function Input({ className, style, dense = false, type, ...props }: InputProps) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      data-density={dense ? "dense" : "default"}
      {...applyProps(
        className,
        style,
        styles.base,
        dense ? styles.heightDense : styles.heightDefault,
      )}
      {...props}
    />
  );
}

export { Input };
export type { InputProps };
