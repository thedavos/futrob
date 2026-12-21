import { Select as SelectPrimitive } from "@base-ui/react/select";
import { CheckIcon, CaretDownIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";

import { applyProps, type HostClassName } from "#styles/apply";
import { colors, z } from "#styles/tokens.stylex";
import { elevation } from "#styles/elevation";
import { media } from "#styles/media.stylex";
import { typography } from "#styles/typography";
import { focusRing } from "./focus-ring.styles";

const styles = stylex.create({
  trigger: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    alignItems: "center",
    justifyContent: "space-between",
    gap: "0.5rem",
    borderRadius: "var(--corner-lg)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: {
      default: "color-mix(in oklab, var(--input) 64%, var(--surface))",
      ":hover": colors.input,
      ":is([data-popup-open])": colors.ring,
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
    textAlign: "left",
    fontSize: {
      default: "1rem",
      [media.sm]: "0.875rem",
    },
    lineHeight: {
      default: "1.5rem",
      [media.sm]: "1.25rem",
    },
    color: {
      default: colors.foreground,
      ":is([data-placeholder])": colors.textTertiary,
      ":disabled": colors.textTertiary,
    },
    transitionProperty: "background-color, border-color, box-shadow",
    transitionDuration: { default: "var(--duration-fast)", [media.reduceMotion]: "0ms" },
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
  triggerIcon: { flexShrink: 0, width: "1rem", height: "1rem", color: colors.mutedForeground },
  positioner: {
    zIndex: z.popover,
    outlineWidth: 0,
    outlineStyle: "none",
  },
  content: {
    minWidth: "min(var(--available-width), var(--anchor-width))",
    maxWidth: "var(--available-width)",
    transformOrigin: "var(--transform-origin)",
    overflow: "hidden",
    borderRadius: "var(--corner-lg)",
    backgroundColor: colors.popover,
    padding: "0.25rem",
    color: colors.popoverForeground,
    transitionProperty: "opacity, scale",
    transitionTimingFunction: "var(--ease-emphasized)",
    transitionDuration: { default: "var(--duration-normal)", [media.reduceMotion]: "0ms" },
    scale: {
      default: 1,
      ":is([data-starting-style])": 0.98,
      ":is([data-ending-style])": 0.98,
    },
  },
  list: {
    maxHeight: "min(20rem, calc(var(--available-height) - 0.5rem))",
    overflowY: "auto",
    overscrollBehavior: "contain",
  },
  label: {
    paddingInline: "0.5rem",
    paddingBlock: "0.5rem",
    color: colors.mutedForeground,
  },
  item: {
    position: "relative",
    display: "flex",
    minHeight: {
      default: "var(--control-height-dense)",
      [media.denseTouch]: "var(--control-height-touch)",
    },
    overflowWrap: "anywhere",
    fontWeight: 500,
    cursor: "pointer",
    alignItems: "center",
    gap: "0.5rem",
    borderRadius: "var(--corner-md)",
    paddingBlock: "0.25rem",
    paddingRight: "2rem",
    paddingLeft: "0.5rem",
    fontSize: "0.875rem",
    lineHeight: "1.25rem",
    userSelect: "none",
    backgroundColor: {
      default: null,
      ":is([data-highlighted])": colors.surface,
      ":is([data-selected])": colors.accent,
    },
    color: {
      default: null,
      ":is([data-selected])": colors.accentForeground,
      ":is([data-disabled])": colors.textDisabled,
    },
    pointerEvents: {
      default: null,
      ":is([data-disabled])": "none",
    },
  },
  itemIndicator: {
    position: "absolute",
    right: "0.5rem",
    display: "inline-flex",
    width: "1rem",
    height: "1rem",
    alignItems: "center",
    justifyContent: "center",
  },
  itemIndicatorIcon: {
    width: "1rem",
    height: "1rem",
  },
  separator: {
    marginInline: "0.375rem",
    marginBlock: "0.25rem",
    height: 1,
    backgroundColor: colors.borderSubtle,
  },
});

const Select = SelectPrimitive.Root;
const SelectGroup = SelectPrimitive.Group;
const SelectValue = SelectPrimitive.Value;

type SelectTriggerProps = Omit<SelectPrimitive.Trigger.Props, "className"> & {
  className?: HostClassName | SelectPrimitive.Trigger.Props["className"];
  /** Compact desktop/operator mode. Touch layouts stay at the accessible 44px target. */
  dense?: boolean;
};

function SelectTrigger({
  children,
  className,
  style,
  dense = false,
  ...props
}: SelectTriggerProps) {
  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      data-density={dense ? "dense" : "default"}
      {...applyProps(
        className,
        style,
        styles.trigger,
        dense ? styles.heightDense : styles.heightDefault,
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon>
        <CaretDownIcon
          aria-hidden="true"
          data-slot="select-trigger-icon"
          {...applyProps(undefined, undefined, styles.triggerIcon)}
        />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

function SelectContent({
  align = "start",
  alignItemWithTrigger = false,
  positionMethod,
  children,
  className,
  style,
  sideOffset = 6,
  ...props
}: Omit<SelectPrimitive.Popup.Props, "className"> &
  Pick<
    SelectPrimitive.Positioner.Props,
    "align" | "alignItemWithTrigger" | "positionMethod" | "sideOffset"
  > & {
    className?: HostClassName | SelectPrimitive.Popup.Props["className"];
  }) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Positioner
        align={align}
        alignItemWithTrigger={alignItemWithTrigger}
        positionMethod={positionMethod}
        {...applyProps(undefined, undefined, styles.positioner)}
        sideOffset={sideOffset}
      >
        <SelectPrimitive.Popup
          data-slot="select-content"
          {...applyProps(className, style, styles.content, elevation.md)}
          {...props}
        >
          <SelectPrimitive.List {...applyProps(undefined, undefined, styles.list)}>
            {children}
          </SelectPrimitive.List>
        </SelectPrimitive.Popup>
      </SelectPrimitive.Positioner>
    </SelectPrimitive.Portal>
  );
}

function SelectLabel({
  className,
  style,
  ...props
}: Omit<SelectPrimitive.Label.Props, "className"> & {
  className?: HostClassName | SelectPrimitive.Label.Props["className"];
}) {
  return (
    <SelectPrimitive.Label
      data-slot="select-label"
      {...applyProps(className, style, typography.label, styles.label)}
      {...props}
    />
  );
}

function SelectGroupLabel({
  className,
  style,
  ...props
}: Omit<SelectPrimitive.GroupLabel.Props, "className"> & {
  className?: HostClassName | SelectPrimitive.GroupLabel.Props["className"];
}) {
  return (
    <SelectPrimitive.GroupLabel
      data-slot="select-group-label"
      {...applyProps(className, style, typography.label, styles.label)}
      {...props}
    />
  );
}

function SelectItem({
  children,
  className,
  style,
  ...props
}: Omit<SelectPrimitive.Item.Props, "className"> & {
  className?: HostClassName | SelectPrimitive.Item.Props["className"];
}) {
  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      {...applyProps(className, style, styles.item, focusRing.inset)}
      {...props}
    >
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator {...applyProps(undefined, undefined, styles.itemIndicator)}>
        <CheckIcon
          weight="bold"
          aria-hidden="true"
          {...applyProps(undefined, undefined, styles.itemIndicatorIcon)}
        />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  );
}

function SelectSeparator({
  className,
  style,
  ...props
}: Omit<SelectPrimitive.Separator.Props, "className"> & {
  className?: HostClassName | SelectPrimitive.Separator.Props["className"];
}) {
  return (
    <SelectPrimitive.Separator
      data-slot="select-separator"
      {...applyProps(className, style, styles.separator)}
      {...props}
    />
  );
}

export {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
};
export type { SelectTriggerProps };

// Shared by the searchable variant.
export { styles as selectStyles };
