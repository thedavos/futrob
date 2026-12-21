import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import * as stylex from "@stylexjs/stylex";

import { useId, useRef, useState, type ReactElement, type ReactNode } from "react";
import { floating } from "./floating-arrow.styles";
import { applyStyles, applyProps, type HostClassName } from "#styles/apply";
import { colors, z } from "#styles/tokens.stylex";

const styles = stylex.create({
  positioner: {
    zIndex: z.tooltip,
    outlineWidth: 0,
    outlineStyle: "none",
  },
  content: {
    maxWidth: "min(16rem, var(--available-width))",
    overflowWrap: "anywhere",
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    transformOrigin: "var(--transform-origin)",
    borderRadius: "var(--corner-md)",
    backgroundColor: colors.popover,
    paddingInline: "0.625rem",
    paddingBlock: "0.375rem",
    fontSize: "0.75rem",
    lineHeight: "1rem",
    fontWeight: 500,
    color: colors.foreground,
    boxShadow: "0 8px 24px -4px rgb(0 0 0 / 48%), 0 2px 6px rgb(0 0 0 / 26%)",
    transitionDuration: "var(--duration-fast)",
  },
  icon: { color: colors.primary, display: "inline-flex", flexShrink: 0 },
  text: { minWidth: 0 },
});

const TooltipProvider = TooltipPrimitive.Provider;
const Tooltip = TooltipPrimitive.Root;
const TooltipTrigger = TooltipPrimitive.Trigger;

function TooltipContent({
  align = "center",
  className,
  style,
  side = "top",
  sideOffset = 8,
  icon,
  children,
  ...props
}: Omit<TooltipPrimitive.Popup.Props, "className"> &
  Pick<TooltipPrimitive.Positioner.Props, "align" | "side" | "sideOffset"> & {
    icon?: ReactNode;
    className?: HostClassName | TooltipPrimitive.Popup.Props["className"];
  }) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Positioner
        align={align}
        arrowPadding={10}
        {...applyProps(undefined, undefined, styles.positioner)}
        side={side}
        sideOffset={sideOffset}
      >
        <TooltipPrimitive.Popup
          role="tooltip"
          data-slot="tooltip-content"
          {...applyProps(className, style, styles.content, floating.enter)}
          {...props}
        >
          <TooltipPrimitive.Arrow {...applyStyles(floating.arrow)} />
          {icon && (
            <span aria-hidden {...applyStyles(styles.icon)}>
              {icon}
            </span>
          )}
          <span {...applyStyles(styles.text)}>{children}</span>
        </TooltipPrimitive.Popup>
      </TooltipPrimitive.Positioner>
    </TooltipPrimitive.Portal>
  );
}

/** For a dedicated help button. Action buttons keep their own first click. */
export function InfoTooltip({
  trigger,
  icon,
  children,
}: {
  trigger: ReactElement;
  icon?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const descriptionId = useId();
  const wasOpen = useRef(false);
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger
        aria-describedby={open ? descriptionId : undefined}
        closeOnClick={false}
        // Focus can open the tooltip between pointerdown and click.
        onPointerDown={() => {
          wasOpen.current = open;
        }}
        onClick={(event) => setOpen(event.detail === 0 ? !open : !wasOpen.current)}
        render={trigger}
      />
      <TooltipContent id={descriptionId} icon={icon}>
        {children}
      </TooltipContent>
    </Tooltip>
  );
}

export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger };
