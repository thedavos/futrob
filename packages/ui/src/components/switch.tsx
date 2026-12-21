import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { media } from "#styles/media.stylex";
import * as stylex from "@stylexjs/stylex";

import { applyProps, type HostClassName } from "#styles/apply";
import { colors } from "#styles/tokens.stylex";
import { focusRing } from "./focus-ring.styles";

const styles = stylex.create({
  root: {
    position: "relative",
    display: "inline-flex",
    height: "1.375rem",
    width: "2.5rem",
    // Reserve the two extra pixels on each side of the 40px track for the hit area.
    marginInline: "0.125rem",
    flexShrink: 0,
    alignItems: "center",
    borderRadius: "var(--corner-full)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: {
      default: "transparent",
      ":focus-visible": colors.ring,
      ':is([aria-invalid="true"])': colors.danger,
      ':is([aria-invalid="true"]):focus-visible': colors.danger,
      ":disabled": colors.border,
      ":is([data-disabled])": colors.border,
      ":is([data-checked][data-disabled])": colors.border,
    },
    backgroundColor: {
      default: "color-mix(in oklab, var(--input) 62%, var(--surface))",
      ":is([data-checked])": colors.primary,
      ":is([data-unchecked])": "color-mix(in oklab, var(--input) 62%, var(--surface))",
      ":disabled": colors.muted,
      ":is([data-disabled])": colors.muted,
      ":is([data-checked][data-disabled])": colors.muted,
      ":is([data-unchecked][data-disabled])": colors.muted,
    },
    padding: "0.125rem",
    transitionProperty: "background-color, border-color, box-shadow",
    transitionDuration: { default: "var(--duration-fast)", [media.reduceMotion]: "0ms" },
    transitionTimingFunction: "var(--ease-emphasized)",
    boxShadow: {
      default: null,
      ':is([aria-invalid="true"])': "0 0 0 2px color-mix(in oklab, var(--danger) 15%, transparent)",
    },
    cursor: {
      default: null,
      ":disabled": "not-allowed",
      ":is([data-disabled])": "not-allowed",
    },
    "::after": {
      content: '""',
      position: "absolute",
      // The absolute containing block excludes the 1px border on each side.
      insetBlock: "-0.75rem",
      insetInline: "-0.1875rem",
    },
  },
  thumb: {
    pointerEvents: "none",
    display: "block",
    width: "1rem",
    height: "1rem",
    borderRadius: "var(--corner-full)",
    backgroundColor: {
      default: colors.background,
      ":is([data-checked])": colors.primaryForeground,
      ":is([data-disabled])": colors.textDisabled,
      ":is([data-checked][data-disabled])": colors.textDisabled,
    },
    transitionProperty: "translate",
    transitionDuration: { default: "var(--duration-fast)", [media.reduceMotion]: "0ms" },
    transitionTimingFunction: "var(--ease-emphasized)",
    translate: {
      default: "0 0",
      ":is([data-checked])": "1.125rem 0",
      ":is([data-unchecked])": "0 0",
    },
  },
});

type SwitchProps = Omit<SwitchPrimitive.Root.Props, "className"> & {
  className?: HostClassName | SwitchPrimitive.Root.Props["className"];
};

function Switch({ className, style, ...props }: SwitchProps) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      {...applyProps(className, style, styles.root, focusRing.outset)}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        {...applyProps(undefined, undefined, styles.thumb)}
      />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
