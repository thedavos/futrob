import { Radio } from "@base-ui/react/radio";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { CheckIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";

import { applyProps, type HostClassName } from "#styles/apply";
import { colors } from "#styles/tokens.stylex";
import { focusRing } from "./focus-ring.styles";
import { media } from "#styles/media.stylex";

const styles = stylex.create({
  group: {
    display: "grid",
    gap: "0.75rem",
  },
  item: {
    position: "relative",
    display: "flex",
    alignItems: "center",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: {
      default: colors.input,
      ":focus-visible": colors.ring,
      ":is([data-checked])": colors.primary,
      ":is([data-disabled])": colors.border,
      ":is([data-checked][data-disabled])": colors.border,
    },
    backgroundColor: {
      default: colors.surface,
      ":hover": colors.muted,
      ":is([data-checked])": colors.accent,
      ":is([data-checked]):hover": colors.accent,
      ":is([data-disabled])": colors.muted,
      ":is([data-checked][data-disabled])": colors.muted,
    },
    color: {
      default: colors.foreground,
      ":is([data-checked])": colors.primary,
      ":is([data-disabled])": colors.textDisabled,
      ":is([data-checked][data-disabled])": colors.textDisabled,
    },
    transitionProperty: "background-color, border-color, color, scale",
    transitionDuration: { default: "var(--duration-fast)", [media.reduceMotion]: "0ms" },
    transitionTimingFunction: "var(--ease-emphasized)",
    pointerEvents: {
      default: null,
      ":is([data-disabled])": "none",
    },
    cursor: {
      default: "pointer",
      ":is([data-disabled])": "not-allowed",
    },
    scale: {
      default: 1,
      ":active": 0.96,
    },
  },
  tile: {
    minHeight: {
      default: "6rem",
      [media.sm]: "7rem",
    },
    flexDirection: {
      default: "row",
      [media.sm]: "column",
    },
    justifyContent: {
      default: "flex-start",
      [media.sm]: "center",
    },
    gap: {
      default: "1rem",
      [media.sm]: "0.75rem",
    },
    borderRadius: "var(--corner-xl)",
    paddingTop: {
      default: "0.75rem",
      [media.sm]: "1.25rem",
    },
    paddingBottom: {
      default: "0.75rem",
      [media.sm]: "1.25rem",
    },
    paddingRight: {
      default: "3rem",
      [media.sm]: "1.25rem",
    },
    paddingLeft: {
      default: "1rem",
      [media.sm]: "1.25rem",
    },
    textAlign: {
      default: "left",
      [media.sm]: "center",
    },
  },
  pill: {
    minHeight: "var(--control-height)",
    justifyContent: "center",
    gap: "0.5rem",
    borderRadius: "var(--corner-md)",
    paddingInline: "1rem",
    paddingBlock: "0.5rem",
  },
  pillDense: {
    minHeight: {
      default: "var(--control-height-dense)",
      [media.denseTouch]: "var(--control-height-touch)",
    },
    paddingInline: "0.75rem",
    paddingBlock: 0,
    fontSize: "0.875rem",
    lineHeight: "1.25rem",
  },
  indicator: {
    position: "absolute",
    right: "0.75rem",
    top: "0.75rem",
    display: "flex",
    width: "1.5rem",
    height: "1.5rem",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: "var(--corner-full)",
    backgroundColor: colors.primary,
    color: colors.primaryForeground,
    transitionProperty: "opacity, scale",
    transitionDuration: { default: "var(--duration-fast)", [media.reduceMotion]: "0ms" },
    transitionTimingFunction: "var(--ease-emphasized)",
    scale: {
      default: 1,
      ":is([data-unchecked])": 0.25,
      ":is([data-checked])": 1,
    },
    opacity: {
      default: null,
      ":is([data-unchecked])": 0,
      ":is([data-checked])": 1,
    },
  },
  indicatorIcon: {
    width: "1rem",
    height: "1rem",
  },
});

const appearanceStyles = {
  tile: styles.tile,
  pill: styles.pill,
} as const;

export type ChoiceGroupAppearance = keyof typeof appearanceStyles;

function ChoiceGroup<Value>({
  className,
  style,
  ...props
}: Omit<RadioGroupPrimitive.Props<Value>, "className"> & { className?: HostClassName }) {
  return (
    <RadioGroupPrimitive
      data-slot="choice-group"
      {...applyProps(className, style, styles.group)}
      {...props}
    />
  );
}

type ChoiceGroupItemProps<Value = string> = Omit<Radio.Root.Props<Value>, "className"> & {
  appearance?: ChoiceGroupAppearance;
  className?: HostClassName;
  /** Compact desktop/operator mode. Touch layouts stay at the accessible 44px target. */
  dense?: boolean;
};

function ChoiceGroupItem<Value>({
  appearance = "tile",
  className,
  dense = false,
  style,
  ...props
}: ChoiceGroupItemProps<Value>) {
  return (
    <Radio.Root
      data-slot="choice-group-item"
      data-appearance={appearance}
      data-density={dense ? "dense" : "default"}
      {...applyProps(
        className,
        style,
        styles.item,
        appearanceStyles[appearance],
        dense && appearance === "pill" && styles.pillDense,
        focusRing.outset,
      )}
      {...props}
    />
  );
}

function ChoiceGroupIndicator({
  className,
  style,
  ...props
}: Omit<Radio.Indicator.Props, "className"> & {
  className?: HostClassName | Radio.Indicator.Props["className"];
}) {
  return (
    <Radio.Indicator
      keepMounted
      data-slot="choice-group-indicator"
      {...applyProps(className, style, styles.indicator)}
      {...props}
    >
      <CheckIcon
        aria-hidden="true"
        weight="bold"
        {...applyProps(undefined, undefined, styles.indicatorIcon)}
      />
    </Radio.Indicator>
  );
}

export {
  ChoiceGroup,
  ChoiceGroupIndicator,
  ChoiceGroupItem,
  appearanceStyles as choiceGroupItemVariants,
};
export type { ChoiceGroupItemProps };
