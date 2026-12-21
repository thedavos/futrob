import type { ComponentProps, ReactNode } from "react";
import { AlertDialog as AlertDialogPrimitive } from "@base-ui/react/alert-dialog";
import * as stylex from "@stylexjs/stylex";

import { applyProps, applyStyles, type HostClassName } from "#styles/apply";
import { colors, z } from "#styles/tokens.stylex";
import { elevation } from "#styles/elevation";
import { media } from "#styles/media.stylex";

const styles = stylex.create({
  backdrop: {
    position: "fixed",
    inset: 0,
    // Alerts may open over another dialog. Its surface must also be dimmed.
    zIndex: z.dialog,
    backgroundColor: "color-mix(in oklab, var(--neutral-950) 55%, transparent)",
    backdropFilter: "blur(2px)",
    transitionProperty: "opacity",
    transitionDuration: "var(--duration-normal)",
  },
  viewport: {
    position: "fixed",
    inset: 0,
    zIndex: z.dialog,
    display: "grid",
    placeItems: "center",
    overflowY: "auto",
    padding: "1rem",
  },
  content: {
    width: "100%",
    maxWidth: "28rem",
    transformOrigin: "center",
    borderRadius: "var(--corner-xl)",
    backgroundColor: colors.popover,
    padding: { default: "1.125rem", [media.sm]: "1.375rem" },
    color: colors.popoverForeground,
    transitionProperty: "opacity, scale",
    transitionDuration: "var(--duration-normal)",
    transitionTimingFunction: "var(--ease-emphasized)",
    outlineWidth: 0,
    outlineStyle: "none",
  },
  impactViewport: {
    padding: { default: 0, [media.md]: "1rem" },
    display: "flex",
    flexDirection: "column",
    justifyContent: { default: "flex-end", [media.md]: "center" },
    alignItems: "center",
  },
  impact: {
    display: "flex",
    flexDirection: "column",
    maxWidth: { default: "none", [media.md]: "28rem" },
    maxHeight: { default: "85dvh", [media.md]: "calc(100dvh - 2rem)" },
    borderRadius: {
      default: "var(--corner-xl) var(--corner-xl) 0 0",
      [media.md]: "var(--corner-xl)",
    },
    padding: 0,
    paddingBottom: { default: "env(safe-area-inset-bottom)", [media.md]: 0 },
    transitionProperty: "opacity, translate, scale",
    transitionDuration: { default: "var(--duration-slow)", [media.md]: "var(--duration-normal)" },
  },
  handle: {
    display: { default: "block", [media.md]: "none" },
    flexShrink: 0,
    width: "2.25rem",
    height: "0.25rem",
    borderRadius: "var(--corner-xl)",
    backgroundColor: colors.borderStrong,
    alignSelf: "center",
    marginTop: "0.625rem",
  },
  heading: {
    display: "flex",
    alignItems: "flex-start",
    flexDirection: { default: "column", [media.sm]: "row" },
    gap: "0.75rem",
    minWidth: 0,
  },

  badge: {
    display: "grid",
    placeItems: "center",
    width: "2.25rem",
    height: "2.25rem",
    flexShrink: 0,
    borderRadius: "var(--corner-lg)",
    backgroundColor: "color-mix(in srgb, currentColor 10%, var(--surface))",
  },
  primary: { color: colors.primary },
  warning: { color: colors.warning },
  danger: { color: colors.danger },
  header: {
    minWidth: 0,
    overflowWrap: "anywhere",
    display: "flex",
    flexDirection: "column",
    gap: "0.5rem",
    textAlign: "left",
  },
  footer: {
    "--control-height-dense": {
      default: null,
      "@media (max-width: 47.999rem), (any-pointer: coarse)": "var(--control-height-touch)",
    },
    marginTop: "1.25rem",
    flexWrap: "wrap",
    display: "flex",
    flexDirection: {
      default: "column-reverse",
      [media.sm]: "row",
    },
    justifyContent: {
      default: null,
      [media.sm]: "flex-end",
    },
    gap: "0.5rem",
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

const AlertDialog = AlertDialogPrimitive.Root;
const AlertDialogTrigger = AlertDialogPrimitive.Trigger;
const AlertDialogAction = AlertDialogPrimitive.Close;
const AlertDialogCancel = AlertDialogPrimitive.Close;

function AlertDialogContent({
  layout = "compact",
  children,
  className,
  style,
  ...props
}: Omit<AlertDialogPrimitive.Popup.Props, "className"> & {
  layout?: "compact" | "impact";
  className?: HostClassName | AlertDialogPrimitive.Popup.Props["className"];
}) {
  const impact = layout === "impact";
  return (
    <AlertDialogPrimitive.Portal>
      <AlertDialogPrimitive.Backdrop forceRender {...applyStyles(styles.backdrop)} />
      <AlertDialogPrimitive.Viewport
        {...applyStyles(styles.viewport, impact && styles.impactViewport)}
      >
        <AlertDialogPrimitive.Popup
          data-slot="alert-dialog-content"
          data-layout={layout}
          {...applyProps(className, style, styles.content, impact && styles.impact, elevation.lg)}
          {...props}
        >
          {impact ? <span aria-hidden {...applyStyles(styles.handle)} /> : null}
          {children}
        </AlertDialogPrimitive.Popup>
      </AlertDialogPrimitive.Viewport>
    </AlertDialogPrimitive.Portal>
  );
}

function AlertDialogHeader({
  className,
  style,
  icon,
  tone = "primary",
  children,
  ...props
}: Omit<ComponentProps<"div">, "className"> & {
  className?: HostClassName;
  icon?: ReactNode;
  tone?: "primary" | "warning" | "danger";
}) {
  return (
    <div
      data-slot="alert-dialog-header"
      {...applyProps(className, style, styles.heading)}
      {...props}
    >
      {icon ? (
        <span aria-hidden {...applyStyles(styles.badge, styles[tone])}>
          {icon}
        </span>
      ) : null}
      <div {...applyStyles(styles.header)}>{children}</div>
    </div>
  );
}

function AlertDialogFooter({
  className,
  style,
  ...props
}: Omit<ComponentProps<"div">, "className"> & { className?: HostClassName }) {
  return (
    <div
      data-slot="alert-dialog-footer"
      {...applyProps(className, style, styles.footer)}
      {...props}
    />
  );
}

function AlertDialogTitle({
  className,
  style,
  ...props
}: Omit<AlertDialogPrimitive.Title.Props, "className"> & {
  className?: HostClassName | AlertDialogPrimitive.Title.Props["className"];
}) {
  return (
    <AlertDialogPrimitive.Title
      data-slot="alert-dialog-title"
      {...applyProps(className, style, styles.title)}
      {...props}
    />
  );
}

function AlertDialogDescription({
  className,
  style,
  ...props
}: Omit<AlertDialogPrimitive.Description.Props, "className"> & {
  className?: HostClassName | AlertDialogPrimitive.Description.Props["className"];
}) {
  return (
    <AlertDialogPrimitive.Description
      data-slot="alert-dialog-description"
      {...applyProps(className, style, styles.description)}
      {...props}
    />
  );
}

export {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
};
