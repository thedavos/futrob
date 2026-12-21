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
  content: {
    position: "fixed",
    zIndex: z.dialog,
    display: "flex",
    backgroundColor: colors.surface,
    color: colors.popoverForeground,
    transitionProperty: "opacity, translate",
    transitionDuration: "var(--duration-slow)",
    transitionTimingFunction: "var(--ease-emphasized)",
    outlineWidth: 0,
    outlineStyle: "none",
  },
  sideTop: {
    top: 0,
    right: 0,
    left: 0,
    maxHeight: "85dvh",
    flexDirection: "column",
    "--sheet-exit-translate": "0 -100%",
  },
  sideRight: {
    top: 0,
    right: 0,
    bottom: 0,
    width: "min(26rem, 90vw)",
    flexDirection: "column",
    "--sheet-exit-translate": "100% 0",
  },
  sideBottom: {
    paddingBottom: "env(safe-area-inset-bottom)",
    borderTopLeftRadius: "var(--corner-xl)",
    borderTopRightRadius: "var(--corner-xl)",
    right: 0,
    bottom: 0,
    left: 0,
    maxHeight: "85dvh",
    flexDirection: "column",
    "--sheet-exit-translate": "0 100%",
  },
  /**
   * Bottom sheet below `md`, right panel from `md`. Pure CSS, so crossing the breakpoint never
   * remounts the content: focus and scroll position survive a rotation or resize.
   */
  sideAdaptive: {
    top: { default: "auto", [media.md]: 0 },
    right: 0,
    bottom: 0,
    left: { default: 0, [media.md]: "auto" },
    width: { default: "100%", [media.md]: "min(28rem, 90vw)" },
    maxHeight: { default: "85dvh", [media.md]: "none" },
    flexDirection: "column",
    borderTopLeftRadius: { default: "var(--corner-xl)", [media.md]: 0 },
    borderTopRightRadius: { default: "var(--corner-xl)", [media.md]: 0 },
    // Below md the sheet touches the bottom edge: keep its last row clear of the home indicator.
    paddingBottom: { default: "env(safe-area-inset-bottom)", [media.md]: 0 },
    "--sheet-exit-translate": { default: "0 100%", [media.md]: "100% 0" },
  },
  sideLeft: {
    top: 0,
    bottom: 0,
    left: 0,
    width: "min(26rem, 90vw)",
    flexDirection: "column",
    "--sheet-exit-translate": "-100% 0",
  },
});

const sideStyles = {
  top: styles.sideTop,
  right: styles.sideRight,
  bottom: styles.sideBottom,
  left: styles.sideLeft,
  adaptive: styles.sideAdaptive,
} as const;

export type SheetSide = keyof typeof sideStyles;

const Sheet = DialogPrimitive.Root;
const SheetTrigger = DialogPrimitive.Trigger;
const SheetClose = DialogPrimitive.Close;

function SheetContent({
  children,
  className,
  style,
  side = "right",
  closeLabel = "Cerrar",
  ...props
}: Omit<DialogPrimitive.Popup.Props, "className"> & {
  side?: SheetSide;
  closeLabel?: string;
  className?: HostClassName;
}) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Backdrop
        data-slot="sheet-backdrop"
        {...applyProps(undefined, undefined, styles.backdrop)}
      />
      <DialogPrimitive.Popup
        data-slot="sheet-content"
        {...applyProps(className, style, styles.content, elevation.lg, sideStyles[side])}
        {...props}
      >
        {side === "adaptive" || side === "bottom" ? (
          <span aria-hidden="true" {...applyProps(undefined, undefined, overlay.handle)} />
        ) : null}
        {children}
        <DialogPrimitive.Close
          aria-label={closeLabel}
          {...applyProps(undefined, undefined, overlay.close, focusRing.outset)}
        >
          <XIcon aria-hidden="true" {...applyProps(undefined, undefined, overlay.closeIcon)} />
        </DialogPrimitive.Close>
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  );
}

function SheetHeader({
  className,
  style,
  ...props
}: Omit<ComponentProps<"div">, "className"> & { readonly className?: HostClassName }) {
  return (
    <div data-slot="sheet-header" {...applyProps(className, style, overlay.header)} {...props} />
  );
}

function SheetBody({
  className,
  style,
  ...props
}: Omit<ComponentProps<"div">, "className"> & { readonly className?: HostClassName }) {
  return <div data-slot="sheet-body" {...applyProps(className, style, overlay.body)} {...props} />;
}

function SheetFooter({
  className,
  style,
  ...props
}: Omit<ComponentProps<"div">, "className"> & { readonly className?: HostClassName }) {
  return (
    <div data-slot="sheet-footer" {...applyProps(className, style, overlay.footer)} {...props} />
  );
}

function SheetTitle({
  className,
  style,
  ...props
}: Omit<DialogPrimitive.Title.Props, "className"> & { className?: HostClassName }) {
  return (
    <DialogPrimitive.Title
      data-slot="sheet-title"
      {...applyProps(className, style, overlay.title)}
      {...props}
    />
  );
}

function SheetDescription({
  className,
  style,
  ...props
}: Omit<DialogPrimitive.Description.Props, "className"> & {
  className?: HostClassName | DialogPrimitive.Description.Props["className"];
}) {
  return (
    <DialogPrimitive.Description
      data-slot="sheet-description"
      {...applyProps(className, style, overlay.description)}
      {...props}
    />
  );
}

export {
  Sheet,
  SheetBody,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  sideStyles as sheetVariants,
};
