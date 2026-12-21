import { Button as ButtonPrimitive } from "@base-ui/react/button";
import * as stylex from "@stylexjs/stylex";

import { applyProps, type HostClassName } from "#styles/apply";
import { colors } from "#styles/tokens.stylex";
import { media } from "#styles/media.stylex";

const styles = stylex.create({
  base: {
    cursor: "pointer",
    position: "relative",
    display: "inline-flex",
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: "var(--corner-lg)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: {
      default: "transparent",
      ':is([aria-invalid="true"])': colors.danger,
      ':is([aria-invalid="true"]):focus-visible': colors.danger,
    },
    backgroundClip: "padding-box",
    fontSize: "var(--text-sm)",
    lineHeight: "1.25rem",
    fontWeight: "var(--font-weight-semibold)",
    whiteSpace: "nowrap",
    textDecorationLine: "none",
    transitionProperty: "background-color, border-color, color, scale",
    transitionDuration: { default: "var(--duration-fast)", [media.reduceMotion]: "0s" },
    transitionTimingFunction: "var(--ease-emphasized)",
    outlineColor: {
      default: colors.ring,
      ':is([aria-invalid="true"])': colors.danger,
    },
    outlineOffset: 3,
    outlineStyle: { default: "none", ":focus-visible": "solid" },
    outlineWidth: 2,
    pointerEvents: {
      default: null,
      ":disabled": "none",
    },
  },
  // Applied last for disabled buttons: a dimmed lima reads as muddy olive on graphite, so
  // filled variants switch to a neutral fill instead of lowering opacity.
  disabledFilled: {
    borderColor: colors.border,
    backgroundColor: colors.muted,
    color: colors.mutedForeground,
  },
  disabledPlain: {
    color: colors.textDisabled,
  },
  defaultVariant: {
    borderColor: {
      default: "transparent",
      ":disabled": colors.border,
    },
    backgroundColor: {
      default: colors.primary,
      ":hover": colors.primaryHover,
      ":active": colors.primaryActive,
      ":disabled": colors.muted,
    },
    color: {
      default: colors.primaryForeground,
      ":disabled": colors.mutedForeground,
    },
  },
  outline: {
    borderColor: {
      default: "color-mix(in oklab, var(--text-tertiary) 75%, var(--border))",
      ":hover": colors.borderStrong,
      ":disabled": colors.border,
    },
    backgroundColor: {
      default: "transparent",
      ":hover": colors.muted,
      ":active": colors.mutedActive,
      ':is([aria-expanded="true"])': colors.muted,
      ":disabled": colors.muted,
    },
    color: {
      default: colors.foreground,
      ":disabled": colors.mutedForeground,
    },
  },
  secondary: {
    borderColor: {
      default: "transparent",
      ":disabled": colors.border,
    },
    backgroundColor: {
      default: colors.border,
      ":hover": "color-mix(in oklab, var(--border) 90%, var(--foreground))",
      ":active": colors.surfaceRaised,
      ':is([aria-expanded="true"])': colors.surfaceRaised,
      ":disabled": colors.muted,
    },
    color: {
      default: colors.secondaryForeground,
      ":disabled": colors.mutedForeground,
    },
  },
  ghost: {
    backgroundColor: {
      default: "transparent",
      ":hover": colors.muted,
      ":active": colors.mutedActive,
      ':is([aria-expanded="true"])': colors.muted,
      ":disabled": "transparent",
    },
    color: {
      default: colors.mutedForeground,
      ":hover": colors.foreground,
      ':is([aria-expanded="true"])': colors.foreground,
      ":disabled": colors.textDisabled,
    },
  },
  destructive: {
    backgroundColor: {
      default: colors.danger,
      ":hover": colors.destructiveHover,
      ":active": colors.destructiveActive,
      ":disabled": colors.muted,
    },
    color: {
      default: colors.dangerForeground,
      ":disabled": colors.mutedForeground,
    },
    borderColor: {
      default: "transparent",
      ":disabled": colors.border,
    },
    outlineColor: colors.danger,
  },
  destructiveTrigger: {
    backgroundColor: {
      default: "color-mix(in oklab, var(--danger) 7%, transparent)",
      ":hover": "color-mix(in oklab, var(--danger) 14%, transparent)",
      ":active": "color-mix(in oklab, var(--danger) 20%, transparent)",
    },
    color: colors.danger,
  },
  busy: {
    backgroundColor: "color-mix(in oklab, var(--primary) 10%, var(--surface))",
    borderColor: "transparent",
    color: colors.primary,
  },
  link: {
    borderColor: "transparent",
    backgroundColor: "transparent",
    color: {
      default: colors.mutedForeground,
      ":hover": colors.foreground,
      ":disabled": colors.textDisabled,
    },
    textUnderlineOffset: "3px",
    textDecorationLine: {
      default: "none",
      ":hover": "underline",
      ":disabled": "none",
    },
  },
  sizeDefault: {
    gap: "0.5rem",
    paddingInline: "1rem",
    paddingRight: {
      default: "1rem",
      ":has([data-icon=inline-end])": "0.75rem",
    },
    paddingLeft: {
      default: "1rem",
      ":has([data-icon=inline-start])": "0.75rem",
    },
  },
  compact: {
    gap: "0.375rem",
    borderRadius: "var(--corner-md)",
    paddingInline: "0.75rem",
    paddingLeft: "0.75rem",
    paddingRight: "0.75rem",
  },
  inline: {
    gap: "0.375rem",
    paddingInline: "0.25rem",
    paddingLeft: "0.25rem",
    paddingRight: "0.25rem",
  },
  sizeIcon: {
    aspectRatio: "1",
    paddingInline: 0,
  },
  pressable: {
    scale: {
      default: 1,
      ":active": 0.975,
      [media.reduceMotion]: 1,
    },
  },
  heightDefault: {
    minHeight: "var(--control-height)",
  },
  heightDefaultIcon: {
    width: "var(--control-height)",
    height: "var(--control-height)",
  },
  heightDense: {
    minHeight: {
      default: "var(--control-height-dense)",
      [media.denseTouch]: "var(--control-height-touch)",
    },
  },
  heightDenseIcon: {
    width: {
      default: "var(--control-height-dense)",
      [media.denseTouch]: "var(--control-height-touch)",
    },
    height: {
      default: "var(--control-height-dense)",
      [media.denseTouch]: "var(--control-height-touch)",
    },
  },
});

const variantStyles = {
  default: styles.defaultVariant,
  outline: styles.outline,
  secondary: styles.secondary,
  ghost: styles.ghost,
  destructive: styles.destructive,
  link: styles.link,
} as const;

export type ButtonVariant = keyof typeof variantStyles;

const disabledVariantStyles = {
  default: styles.disabledFilled,
  outline: styles.disabledFilled,
  secondary: styles.disabledFilled,
  ghost: styles.disabledPlain,
  destructive: styles.disabledFilled,
  link: styles.disabledPlain,
} as const;

export type ButtonSize = "default" | "icon";

/** Stops browsers from restoring dynamic `disabled` across reloads (SSR hydration mismatch). */
const disableFormStateRestore = { autoComplete: "off" } as const;

type ButtonProps = Omit<ButtonPrimitive.Props, "className"> & {
  className?: HostClassName | ButtonPrimitive.Props["className"];
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Compact desktop/operator mode. Touch layouts stay at the accessible 44px target. */
  dense?: boolean;
  /** Use a quiet red surface when opening a destructive confirmation. */
  destructiveTrigger?: boolean;
  /** Turn off press feedback for controls that should remain visually anchored. */
  static?: boolean;
};

function Button({
  className,
  style,
  dense = false,
  destructiveTrigger = false,
  nativeButton,
  render,
  variant = "default",
  size = "default",
  static: isStatic = false,
  ...props
}: ButtonProps) {
  const isNativeButton = nativeButton ?? render == null;

  return (
    <ButtonPrimitive
      data-slot="button"
      data-density={dense ? "dense" : "default"}
      nativeButton={isNativeButton}
      render={render}
      {...applyProps(
        className,
        style,
        styles.base,
        variantStyles[variant],
        variant === "destructive" && destructiveTrigger && styles.destructiveTrigger,
        size === "icon" ? styles.sizeIcon : styles.sizeDefault,
        dense && size !== "icon" && styles.compact,
        variant === "link" && size !== "icon" && styles.inline,
        isStatic ? null : styles.pressable,
        dense
          ? size === "icon"
            ? styles.heightDenseIcon
            : styles.heightDense
          : size === "icon"
            ? styles.heightDefaultIcon
            : styles.heightDefault,
        props.disabled ? disabledVariantStyles[variant] : null,
        props.disabled &&
          variant === "default" &&
          (props["aria-busy"] === true || props["aria-busy"] === "true") &&
          styles.busy,
        stylex.defaultMarker(),
      )}
      {...props}
      {...(isNativeButton ? disableFormStateRestore : undefined)}
    />
  );
}

export { Button, variantStyles as buttonVariants };
export type { ButtonProps };
