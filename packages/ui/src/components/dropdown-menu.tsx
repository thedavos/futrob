import { CircleNotchIcon, DotsThreeIcon } from "@phosphor-icons/react";
import { Button } from "./button";
import { focusRing } from "./focus-ring.styles";
import { useId, type ComponentProps, type ReactNode, type Ref } from "react";
import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import * as stylex from "@stylexjs/stylex";

import { applyStyles, applyProps, type HostClassName } from "#styles/apply";
import { colors, z } from "#styles/tokens.stylex";
import { elevation } from "#styles/elevation";
import { media } from "#styles/media.stylex";
import { typography } from "#styles/typography";

const spin = stylex.keyframes({
  from: { transform: "rotate(0deg)" },
  to: { transform: "rotate(360deg)" },
});
const styles = stylex.create({
  pending: {
    animationName: { default: spin, [media.reduceMotion]: "none" },
    animationDuration: "1s",
    animationTimingFunction: "linear",
    animationIterationCount: "infinite",
  },
  positioner: {
    zIndex: z.popover,
    outlineWidth: 0,
    outlineStyle: "none",
  },
  content: {
    maxHeight: "min(24rem, var(--available-height))",
    minWidth: "min(14rem, var(--available-width))",
    maxWidth: "min(22rem, var(--available-width))",
    overscrollBehavior: "contain",
    overflowWrap: "anywhere",
    transformOrigin: "var(--transform-origin)",
    overflowY: "auto",
    borderRadius: "var(--corner-lg)",
    backgroundColor: colors.popover,
    padding: "0.375rem",
    fontSize: "0.875rem",
    lineHeight: "1.25rem",
    color: colors.popoverForeground,
    outlineWidth: 0,
    outlineStyle: "none",
    transitionProperty: "opacity, scale",
    transitionDuration: { default: "var(--duration-normal)", [media.reduceMotion]: "0ms" },
    transitionTimingFunction: "var(--ease-emphasized)",
    // A smaller entrance scale would shrink a 44px row below its hit target. Touch
    // keeps scale at 1 so the open menu stays on the control-height contract.
    scale: {
      default: 1,
      ":is([data-starting-style])": 0.98,
      ":is([data-ending-style])": 0.98,
      [media.denseTouch]: {
        default: 1,
        ":is([data-starting-style])": 1,
        ":is([data-ending-style])": 1,
      },
    },
  },
  context: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    overflowWrap: "anywhere",
    paddingBlock: "0.375rem",
    paddingInline: "0.625rem",
  },
  label: {
    paddingInline: "0.625rem",
    paddingBlock: "0.5rem",
    color: colors.mutedForeground,
  },
  item: {
    display: "flex",
    minHeight: {
      default: "var(--control-height-dense)",
      [media.denseTouch]: "var(--control-height-touch)",
    },
    fontWeight: 500,
    cursor: "pointer",
    alignItems: "center",
    gap: "0.5rem",
    borderRadius: "var(--corner-md)",
    paddingInline: "0.625rem",
    paddingBlock: "0.25rem",
    fontSize: "0.875rem",
    lineHeight: "1.25rem",
    userSelect: "none",
    backgroundColor: {
      default: null,
      ":is([data-highlighted])": colors.surface,
    },
    color: {
      default: null,
      ":is([data-disabled])": colors.textDisabled,
    },
    pointerEvents: {
      default: null,
      ":is([data-disabled])": "none",
    },
  },
  destructive: {
    color: colors.danger,
    backgroundColor: {
      default: null,
      ":is([data-highlighted])": "color-mix(in oklab, var(--danger) 12%, transparent)",
    },
  },
  itemInset: {
    paddingLeft: "2rem",
  },
  separator: {
    marginBlock: "0.25rem",
    marginInline: "0.375rem",
    height: 1,
    backgroundColor: colors.border,
  },
});

const DropdownMenu = MenuPrimitive.Root;
const DropdownMenuTrigger = MenuPrimitive.Trigger;
const DropdownMenuPortal = MenuPrimitive.Portal;
const DropdownMenuGroup = MenuPrimitive.Group;

/** All row commands share one named target, including focus return from dialogs. */
function DropdownMenuActionsTrigger({
  label,
  pendingLabel,
  ref,
  dense = true,
}: {
  readonly label: string;
  readonly pendingLabel?: string;
  readonly ref?: Ref<HTMLButtonElement>;
  readonly dense?: boolean;
}) {
  return (
    <DropdownMenuTrigger
      render={
        <Button
          ref={ref}
          dense={dense}
          aria-label={pendingLabel ?? label}
          aria-busy={!!pendingLabel}
          size="icon"
          type="button"
          variant="secondary"
        />
      }
    >
      {pendingLabel ? (
        <CircleNotchIcon aria-hidden size={16} {...applyStyles(styles.pending)} />
      ) : (
        <DotsThreeIcon aria-hidden size={20} />
      )}
    </DropdownMenuTrigger>
  );
}

function DropdownMenuContent({
  contextLabel,
  children,
  align = "start",
  className,
  style,
  side = "bottom",
  sideOffset = 8,
  ...props
}: Omit<MenuPrimitive.Popup.Props, "className"> &
  Pick<MenuPrimitive.Positioner.Props, "align" | "side" | "sideOffset"> & {
    contextLabel?: ReactNode;
    className?: HostClassName | MenuPrimitive.Popup.Props["className"];
  }) {
  const contextId = useId();
  return (
    <DropdownMenuPortal>
      <MenuPrimitive.Positioner
        align={align}
        {...applyProps(undefined, undefined, styles.positioner)}
        side={side}
        sideOffset={sideOffset}
      >
        <MenuPrimitive.Popup
          data-slot="dropdown-menu-content"
          aria-labelledby={contextLabel && !props["aria-label"] ? contextId : undefined}
          {...applyProps(className, style, styles.content, elevation.md)}
          {...props}
        >
          {contextLabel && (
            <>
              <div
                id={contextId}
                {...applyProps(undefined, undefined, typography.label, styles.context)}
              >
                {contextLabel}
              </div>
              <DropdownMenuSeparator />
            </>
          )}
          {children}
        </MenuPrimitive.Popup>
      </MenuPrimitive.Positioner>
    </DropdownMenuPortal>
  );
}

function DropdownMenuLabel({
  className,
  style,
  ...props
}: Omit<MenuPrimitive.GroupLabel.Props, "className"> & {
  className?: HostClassName | MenuPrimitive.GroupLabel.Props["className"];
}) {
  return (
    <MenuPrimitive.GroupLabel
      data-slot="dropdown-menu-label"
      {...applyProps(className, style, typography.label, styles.label)}
      {...props}
    />
  );
}

function DropdownMenuItem({
  className,
  style,
  destructive,
  inset,
  ...props
}: Omit<MenuPrimitive.Item.Props, "className"> & {
  className?: HostClassName | MenuPrimitive.Item.Props["className"];
  destructive?: boolean;
  inset?: boolean;
}) {
  return (
    <MenuPrimitive.Item
      data-slot="dropdown-menu-item"
      {...applyProps(
        className,
        style,
        styles.item,
        destructive && styles.destructive,
        inset && styles.itemInset,
        focusRing.inset,
      )}
      {...props}
    />
  );
}

function DropdownMenuSeparator({
  className,
  style,
  ...props
}: Omit<ComponentProps<typeof MenuPrimitive.Separator>, "className"> & {
  className?: HostClassName | ComponentProps<typeof MenuPrimitive.Separator>["className"];
}) {
  return (
    <MenuPrimitive.Separator
      data-slot="dropdown-menu-separator"
      {...applyProps(className, style, styles.separator)}
      {...props}
    />
  );
}

export {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuActionsTrigger,
  DropdownMenuTrigger,
};
