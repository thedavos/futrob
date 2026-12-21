import { Field as FieldPrimitive } from "@base-ui/react/field";
import * as React from "react";
import * as stylex from "@stylexjs/stylex";

import { applyProps, type HostClassName } from "#styles/apply";
import { colors } from "#styles/tokens.stylex";
import { media } from "#styles/media.stylex";

const styles = stylex.create({
  base: {
    minHeight: "7rem",
    width: "100%",
    resize: "vertical",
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
    lineHeight: 1.625,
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
  paddingDefault: {
    paddingBlock: "0.625rem",
  },
  paddingDense: {
    paddingBlock: {
      default: "0.5rem",
      [media.maxSm]: "0.625rem",
    },
  },
});

type TextareaProps = Omit<React.ComponentProps<"textarea">, "className"> & {
  className?: HostClassName;
  /** Compact desktop/operator mode. Touch layouts retain comfortable padding. */
  dense?: boolean;
};

function Textarea({
  className,
  style,
  dense = false,
  id,
  name,
  value,
  defaultValue,
  disabled,
  "aria-describedby": describedBy,
  ...props
}: TextareaProps) {
  return (
    <FieldPrimitive.Control
      render={<textarea {...props} />}
      id={id}
      name={name}
      value={value}
      defaultValue={defaultValue}
      disabled={disabled}
      aria-describedby={describedBy}
      data-slot="textarea"
      data-density={dense ? "dense" : "default"}
      {...applyProps(
        className,
        style,
        styles.base,
        dense ? styles.paddingDense : styles.paddingDefault,
      )}
    />
  );
}

export { Textarea };
export type { TextareaProps };
