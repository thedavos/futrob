import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import * as stylex from "@stylexjs/stylex";

import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react";
import { XIcon } from "@phosphor-icons/react";
import { Button } from "./button";
import { floating } from "./floating-arrow.styles";
import { applyStyles, applyProps, type HostClassName } from "#styles/apply";
import { colors, z } from "#styles/tokens.stylex";
import { elevation } from "#styles/elevation";

const styles = stylex.create({
  positioner: {
    zIndex: z.popover,
    outlineWidth: 0,
    outlineStyle: "none",
  },
  backdrop: {
    position: "fixed",
    inset: 0,
    zIndex: z.popover,
    backgroundColor: "color-mix(in oklab, var(--neutral-950) 55%, transparent)",
    transitionProperty: "opacity",
    transitionDuration: "var(--duration-normal)",
    opacity: { default: 1, ":is([data-starting-style],[data-ending-style])": 0 },
  },
  content: {
    position: "relative",
    width: "20rem",
    maxWidth: "var(--available-width)",
    maxHeight: "var(--available-height)",
    display: "flex",
    flexDirection: "column",
    transformOrigin: "var(--transform-origin)",
    borderRadius: "var(--corner-xl)",
    backgroundColor: colors.popover,
    fontSize: "var(--typo-body-size)",
    lineHeight: "1.25rem",
    color: colors.popoverForeground,
    transitionDuration: "var(--duration-normal)",
    outlineStyle: "none",
  },
  sheet: {
    transitionDuration: "var(--duration-slow)",
    width: "100%",
    maxWidth: "100%",
    maxHeight: "85dvh",
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    paddingBottom: "env(safe-area-inset-bottom)",
    transitionProperty: "translate, opacity",
    translate: { default: "0 0", ":is([data-starting-style],[data-ending-style])": "0 100%" },
    transitionTimingFunction: "var(--ease-emphasized)",
  },
  handle: {
    margin: "0.5rem auto 0",
    width: "2.25rem",
    height: 4,
    flexShrink: 0,
    borderRadius: "var(--corner-full)",
    backgroundColor: colors.textDisabled,
  },
  body: {
    padding: "0.875rem 1rem",
    minHeight: 0,
    overflowY: "auto",
    overscrollBehavior: "contain",
    overflowWrap: "anywhere",
  },
  header: {
    display: "flex",
    alignItems: "center",
    gap: "0.625rem",
    padding: "0.75rem 1rem 0",
    flexShrink: 0,
  },
  icon: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    width: "2rem",
    height: "2rem",
    borderRadius: "var(--corner-md)",
    color: colors.primary,
    backgroundColor: colors.accent,
  },
  heading: { minWidth: 0, flex: 1, overflowWrap: "anywhere", fontWeight: 700 },
  close: { marginInlineEnd: "-0.5rem" },
  title: {
    fontSize: "var(--typo-body-size)",
    fontWeight: 700,
    lineHeight: 1.375,
    color: colors.foreground,
  },
  description: {
    marginTop: "0.25rem",
    fontSize: "0.875rem",
    lineHeight: 1.625,
    color: colors.mutedForeground,
  },
});

const SheetContext = createContext(false);
const narrow = "(width < 48rem)";
function subscribe(notify: () => void) {
  const query = window.matchMedia?.(narrow);
  query?.addEventListener("change", notify);
  return () => query?.removeEventListener("change", notify);
}

function Popover<Payload = unknown>({
  mobileSheet = false,
  modal,
  ...props
}: PopoverPrimitive.Root.Props<Payload> & { mobileSheet?: boolean }) {
  // Keep the same popup and its draft mounted across viewport changes.
  const small = useSyncExternalStore(
    subscribe,
    () => window.matchMedia?.(narrow).matches ?? false,
    () => false,
  );
  const sheet = mobileSheet && small;
  return (
    <SheetContext.Provider value={sheet}>
      <PopoverPrimitive.Root modal={sheet || modal} {...props} />
    </SheetContext.Provider>
  );
}
const PopoverTrigger = PopoverPrimitive.Trigger;
const PopoverClose = PopoverPrimitive.Close;

function PopoverContent({
  align = "center",
  children,
  className,
  style,
  side = "bottom",
  sideOffset = 10,
  header,
  bodyClassName,
  footer,
  ...props
}: Omit<PopoverPrimitive.Popup.Props, "className"> &
  Pick<PopoverPrimitive.Positioner.Props, "align" | "side" | "sideOffset"> & {
    header?: { title: string; icon: ReactNode; closeLabel: string; subtitle?: ReactNode };
    bodyClassName?: HostClassName;
    footer?: ReactNode;
    className?: HostClassName | PopoverPrimitive.Popup.Props["className"];
  }) {
  const sheet = useContext(SheetContext);
  return (
    <PopoverPrimitive.Portal>
      {sheet && <PopoverPrimitive.Backdrop {...applyStyles(styles.backdrop)} />}
      <PopoverPrimitive.Positioner
        align={align}
        arrowPadding={14}
        positionMethod={sheet ? "fixed" : undefined}
        disableAnchorTracking={sheet}
        {...applyProps(
          undefined,
          sheet
            ? { top: "auto", left: 0, bottom: 0, right: 0, width: "100%", transform: "none" }
            : undefined,
          styles.positioner,
        )}
        side={side}
        sideOffset={sideOffset}
      >
        <PopoverPrimitive.Popup
          data-slot="popover-content"
          {...applyProps(
            sheet ? undefined : className,
            style,
            styles.content,
            sheet ? styles.sheet : floating.enter,
            sheet ? elevation.lg : elevation.md,
          )}
          {...props}
        >
          {sheet ? (
            <div aria-hidden {...applyStyles(styles.handle)} />
          ) : (
            <PopoverPrimitive.Arrow {...applyStyles(floating.arrow)} />
          )}
          {header && (
            <div {...applyStyles(styles.header)}>
              <span aria-hidden {...applyStyles(styles.icon)}>
                {header.icon}
              </span>
              <div {...applyStyles(styles.heading)}>
                {props["aria-label"] ? header.title : <PopoverTitle>{header.title}</PopoverTitle>}
                {header.subtitle}
              </div>
              <PopoverClose
                render={
                  <Button
                    dense={!sheet}
                    className={styles.close}
                    size="icon"
                    aria-label={header.closeLabel}
                    variant="ghost"
                    type="button"
                  />
                }
              >
                <XIcon aria-hidden size={16} />
              </PopoverClose>
            </div>
          )}
          <div {...applyProps(bodyClassName, undefined, styles.body)}>{children}</div>
          {footer}
        </PopoverPrimitive.Popup>
      </PopoverPrimitive.Positioner>
    </PopoverPrimitive.Portal>
  );
}

function PopoverTitle({
  className,
  style,
  ...props
}: Omit<PopoverPrimitive.Title.Props, "className"> & {
  className?: HostClassName | PopoverPrimitive.Title.Props["className"];
}) {
  return (
    <PopoverPrimitive.Title
      data-slot="popover-title"
      {...applyProps(className, style, styles.title)}
      {...props}
    />
  );
}

function PopoverDescription({
  className,
  style,
  ...props
}: Omit<PopoverPrimitive.Description.Props, "className"> & {
  className?: HostClassName | PopoverPrimitive.Description.Props["className"];
}) {
  return (
    <PopoverPrimitive.Description
      data-slot="popover-description"
      {...applyProps(className, style, styles.description)}
      {...props}
    />
  );
}

export { Popover, PopoverClose, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger };
