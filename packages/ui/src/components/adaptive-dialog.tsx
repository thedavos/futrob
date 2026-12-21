import type { ComponentProps } from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { XIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";

import { applyProps, type HostClassName } from "#styles/apply";
import { colors, z } from "#styles/tokens.stylex";
import { focusRing } from "./focus-ring.styles";
import { overlay } from "./overlay.styles";
import { elevation } from "#styles/elevation";
import { media } from "#styles/media.stylex";

/**
 * One Base UI popup that reads as a bottom sheet below `md` (48rem) and as a centered dialog
 * from `md`. The breakpoint is pure CSS, so rotating or resizing never remounts the content:
 * what was typed and where focus was both survive the change.
 */
const styles = stylex.create({
  backdrop: {
    position: "fixed",
    inset: 0,
    zIndex: z.overlay,
    backgroundColor: "color-mix(in oklab, var(--neutral-950) 55%, transparent)",
    backdropFilter: { default: null, [media.md]: "blur(2px)" },
    transitionProperty: "opacity",
    transitionDuration: "var(--duration-normal)",
  },
  // A parent sheet already occupies the dialog layer. Paint immediately before this viewport.
  nestedBackdrop: { zIndex: z.dialog },
  viewport: {
    position: "fixed",
    inset: 0,
    zIndex: z.dialog,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: { default: "flex-end", [media.md]: "center" },
    padding: { default: 0, [media.md]: "1rem" },
    overflow: "hidden",
  },
  content: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    width: "100%",
    maxWidth: { default: "none", [media.md]: "32rem" },
    maxHeight: { default: "85dvh", [media.md]: "calc(100dvh - 2rem)" },
    minHeight: 0,
    borderRadius: {
      default: "var(--corner-xl) var(--corner-xl) 0 0",
      [media.md]: "var(--corner-xl)",
    },
    // Below md the sheet touches the bottom edge: keep its last row clear of the home indicator.
    paddingBottom: { default: "env(safe-area-inset-bottom)", [media.md]: 0 },
    backgroundColor: colors.surface,
    color: colors.popoverForeground,
    transitionProperty: "opacity, translate, scale",
    transitionDuration: { default: "var(--duration-slow)", [media.md]: "var(--duration-normal)" },
    transitionTimingFunction: "var(--ease-emphasized)",
    outlineWidth: 0,
    outlineStyle: "none",
  },
});

const AdaptiveDialog = DialogPrimitive.Root;
const AdaptiveDialogTrigger = DialogPrimitive.Trigger;
const AdaptiveDialogClose = DialogPrimitive.Close;

export function DialogBackdrop({
  className,
  style,
  ...props
}: Omit<DialogPrimitive.Backdrop.Props, "className"> & {
  className?: HostClassName | DialogPrimitive.Backdrop.Props["className"];
}) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="adaptive-dialog-backdrop"
      {...applyProps(className, style, styles.backdrop, props.forceRender && styles.nestedBackdrop)}
      {...props}
    />
  );
}

type AdaptiveDialogContentProps = Omit<DialogPrimitive.Popup.Props, "className"> & {
  className?: HostClassName | DialogPrimitive.Popup.Props["className"];
  /** Dim the parent surface when opened from another dialog or sheet. */
  showNestedBackdrop?: boolean;
  hideClose?: boolean;
  closeLabel?: string;
};

function AdaptiveDialogContent({
  children,
  className,
  style,
  showNestedBackdrop = false,
  hideClose = false,
  closeLabel = "Cerrar",
  ...props
}: AdaptiveDialogContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogBackdrop forceRender={showNestedBackdrop} />
      <DialogPrimitive.Viewport {...applyProps(undefined, undefined, styles.viewport)}>
        <DialogPrimitive.Popup
          data-slot="adaptive-dialog-content"
          {...applyProps(className, style, styles.content, elevation.lg)}
          {...props}
        >
          <span
            aria-hidden="true"
            data-slot="adaptive-dialog-handle"
            {...applyProps(undefined, undefined, overlay.handle)}
          />
          {children}
          {!hideClose && (
            <DialogPrimitive.Close
              aria-label={closeLabel}
              {...applyProps(undefined, undefined, overlay.close, focusRing.outset)}
            >
              <XIcon aria-hidden="true" {...applyProps(undefined, undefined, overlay.closeIcon)} />
            </DialogPrimitive.Close>
          )}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Viewport>
    </DialogPrimitive.Portal>
  );
}

type SlotProps = Omit<ComponentProps<"div">, "className"> & { readonly className?: HostClassName };

function AdaptiveDialogHeader({ className, style, ...props }: SlotProps) {
  return (
    <div
      data-slot="adaptive-dialog-header"
      {...applyProps(className, style, overlay.header)}
      {...props}
    />
  );
}

/** The only scrolling region: header and footer stay put while it scrolls. */
function AdaptiveDialogBody({ className, style, ...props }: SlotProps) {
  return (
    <div
      data-slot="adaptive-dialog-body"
      {...applyProps(className, style, overlay.body)}
      {...props}
    />
  );
}

function AdaptiveDialogFooter({ className, style, ...props }: SlotProps) {
  return (
    <div
      data-slot="adaptive-dialog-footer"
      {...applyProps(className, style, overlay.footer)}
      {...props}
    />
  );
}

function AdaptiveDialogTitle({
  className,
  style,
  ...props
}: Omit<DialogPrimitive.Title.Props, "className"> & {
  className?: HostClassName | DialogPrimitive.Title.Props["className"];
}) {
  return (
    <DialogPrimitive.Title
      data-slot="adaptive-dialog-title"
      {...applyProps(className, style, overlay.title)}
      {...props}
    />
  );
}

function AdaptiveDialogDescription({
  className,
  style,
  ...props
}: Omit<DialogPrimitive.Description.Props, "className"> & {
  className?: HostClassName | DialogPrimitive.Description.Props["className"];
}) {
  return (
    <DialogPrimitive.Description
      data-slot="adaptive-dialog-description"
      {...applyProps(className, style, overlay.description)}
      {...props}
    />
  );
}

export {
  AdaptiveDialog,
  AdaptiveDialogBody,
  AdaptiveDialogClose,
  AdaptiveDialogContent,
  AdaptiveDialogDescription,
  AdaptiveDialogFooter,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
  AdaptiveDialogTrigger,
};
export type { AdaptiveDialogContentProps };
