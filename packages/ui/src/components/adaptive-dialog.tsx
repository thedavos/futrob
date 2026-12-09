import type { ComponentProps } from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { XIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";

import { applyProps, type HostClassName } from "#styles/apply";
import { colors, z } from "#styles/tokens.stylex";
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
    backgroundColor: colors.popover,
    color: colors.popoverForeground,
    transitionProperty: "opacity, translate, scale",
    transitionDuration: { default: "var(--duration-slow)", [media.md]: "var(--duration-normal)" },
    transitionTimingFunction: "var(--ease-emphasized)",
    outlineWidth: 0,
    outlineStyle: "none",
  },
  handle: {
    display: { default: "block", [media.md]: "none" },
    flexShrink: 0,
    width: "2.5rem",
    height: "0.25rem",
    marginTop: "0.5rem",
    marginInline: "auto",
    borderRadius: "var(--corner-full)",
    backgroundColor: "color-mix(in oklab, var(--muted-foreground) 45%, transparent)",
  },
  close: {
    position: "absolute",
    top: { default: "1rem", [media.md]: "0.75rem" },
    right: "0.75rem",
    display: "inline-flex",
    width: "var(--control-height-touch)",
    height: "var(--control-height-touch)",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: "var(--corner-lg)",
    color: {
      default: colors.mutedForeground,
      ":hover": colors.foreground,
    },
    backgroundColor: {
      default: "transparent",
      ":hover": colors.muted,
    },
    transitionProperty: "color, background-color",
    transitionDuration: "var(--duration-normal)",
    outlineWidth: 0,
    outlineStyle: "none",
    boxShadow: {
      default: null,
      ":focus-visible": "0 0 0 2px color-mix(in oklab, var(--ring) 25%, transparent)",
    },
  },
  closeIcon: {
    width: "1rem",
    height: "1rem",
  },
  header: {
    display: "flex",
    flexShrink: 0,
    flexDirection: "column",
    gap: "0.5rem",
    paddingTop: { default: "1rem", [media.md]: "1.5rem" },
    paddingInlineStart: { default: "1.25rem", [media.md]: "1.5rem" },
    paddingInlineEnd: "4rem",
    textAlign: "left",
  },
  body: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: "auto",
    minHeight: 0,
    overflowY: "auto",
    overscrollBehavior: "contain",
    padding: { default: "1.25rem", [media.md]: "1.5rem" },
  },
  footer: {
    display: "flex",
    flexShrink: 0,
    flexDirection: {
      default: "column-reverse",
      [media.sm]: "row",
    },
    justifyContent: {
      default: null,
      [media.sm]: "flex-end",
    },
    gap: "0.5rem",
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: colors.border,
    paddingBlock: { default: "1rem", [media.md]: "1.25rem" },
    paddingInline: { default: "1.25rem", [media.md]: "1.5rem" },
  },
  title: {
    fontSize: "1.125rem",
    lineHeight: "var(--leading-tight)",
    fontWeight: 600,
    letterSpacing: "var(--tracking-tight)",
    color: colors.foreground,
  },
  description: {
    fontSize: "0.875rem",
    lineHeight: 1.625,
    color: colors.mutedForeground,
  },
});

const AdaptiveDialog = DialogPrimitive.Root;
const AdaptiveDialogTrigger = DialogPrimitive.Trigger;
const AdaptiveDialogClose = DialogPrimitive.Close;

type AdaptiveDialogContentProps = Omit<DialogPrimitive.Popup.Props, "className"> & {
  className?: HostClassName | DialogPrimitive.Popup.Props["className"];
  hideClose?: boolean;
  closeLabel?: string;
};

function AdaptiveDialogContent({
  children,
  className,
  style,
  hideClose = false,
  closeLabel = "Cerrar",
  ...props
}: AdaptiveDialogContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Backdrop
        data-slot="adaptive-dialog-backdrop"
        {...applyProps(undefined, undefined, styles.backdrop)}
      />
      <DialogPrimitive.Viewport {...applyProps(undefined, undefined, styles.viewport)}>
        <DialogPrimitive.Popup
          data-slot="adaptive-dialog-content"
          {...applyProps(className, style, styles.content, elevation.lg)}
          {...props}
        >
          <span
            aria-hidden="true"
            data-slot="adaptive-dialog-handle"
            {...applyProps(undefined, undefined, styles.handle)}
          />
          {children}
          {!hideClose && (
            <DialogPrimitive.Close
              aria-label={closeLabel}
              {...applyProps(undefined, undefined, styles.close)}
            >
              <XIcon aria-hidden="true" {...applyProps(undefined, undefined, styles.closeIcon)} />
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
      {...applyProps(className, style, styles.header)}
      {...props}
    />
  );
}

/** The only scrolling region: header and footer stay put while it scrolls. */
function AdaptiveDialogBody({ className, style, ...props }: SlotProps) {
  return (
    <div
      data-slot="adaptive-dialog-body"
      {...applyProps(className, style, styles.body)}
      {...props}
    />
  );
}

function AdaptiveDialogFooter({ className, style, ...props }: SlotProps) {
  return (
    <div
      data-slot="adaptive-dialog-footer"
      {...applyProps(className, style, styles.footer)}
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
      {...applyProps(className, style, styles.title)}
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
      {...applyProps(className, style, styles.description)}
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
