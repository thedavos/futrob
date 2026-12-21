"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { Toast as ToastPrimitive } from "@base-ui/react/toast";
import {
  CheckCircleIcon,
  InfoIcon,
  WarningCircleIcon,
  WarningIcon,
  XIcon,
} from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";

import { applyProps, applyStyles } from "#styles/apply";
import { motion } from "#styles/motion";
import { elevation } from "#styles/elevation";
import { media } from "#styles/media.stylex";
import { colors, z } from "#styles/tokens.stylex";
import type { Icon } from "#lib/icon";
import { Button } from "../button.tsx";
import { focusRing } from "../focus-ring.styles.ts";

const countdown = stylex.keyframes({
  from: { transform: "scaleX(1)" },
  to: { transform: "scaleX(0)" },
});

const styles = stylex.create({
  viewport: {
    position: "fixed",
    zIndex: z.toast,
    insetInlineStart: { default: "1rem", [media.sm]: "auto" },
    insetInlineEnd: "1rem",
    bottom: "calc(1rem + max(env(safe-area-inset-bottom, 0px), var(--toast-bottom-inset, 0px)))",
    alignItems: { default: "center", [media.sm]: "flex-end" },
    display: "flex",
    flexDirection: "column-reverse",
    gap: "0.5rem",
    width: { default: "auto", [media.sm]: "24rem" },
    maxWidth: "calc(100vw - 2rem)",
    outlineWidth: 0,
    outlineStyle: "none",
    // The viewport spans the stack's box; only the toasts themselves take pointer input.
    pointerEvents: "none",
  },
  root: {
    position: "relative",
    display: "grid",
    gridTemplateColumns: "auto minmax(0, 1fr) auto",
    alignItems: "center",
    width: "fit-content",
    maxWidth: "100%",
    overflow: "hidden",
    columnGap: "0.625rem",
    paddingBlock: "0.375rem",
    paddingInlineStart: "0.75rem",
    paddingInlineEnd: "0.25rem",
    borderRadius: "var(--corner-xl)",
    backgroundColor: colors.popover,
    color: colors.popoverForeground,
    pointerEvents: "auto",
    transitionProperty: "opacity, translate",
    transitionDuration: "var(--duration-normal)",
    transitionTimingFunction: "var(--ease-emphasized)",
  },
  badge: {
    display: "grid",
    placeItems: "center",
    width: "2rem",
    height: "2rem",
    borderRadius: "var(--corner-lg)",
    backgroundColor: "color-mix(in srgb, currentColor 12%, transparent)",
  },
  icon: { width: "1.25rem", height: "1.25rem" },
  default: { color: colors.info },
  success: { color: colors.success },
  warning: { color: colors.warning },
  destructive: { color: colors.danger },
  content: {
    minWidth: 0,
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.5rem",
    paddingBlock: "0.25rem",
  },
  withAction: { paddingBlock: 0 },
  copy: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: "0.125rem",
    minWidth: 0,
  },
  title: {
    margin: 0,
    fontSize: "var(--text-sm)",
    lineHeight: 1.3,
    fontWeight: 600,
    color: colors.foreground,
    overflowWrap: "anywhere",
  },
  description: {
    margin: 0,
    fontSize: "var(--text-xs)",
    lineHeight: 1.55,
    color: colors.mutedForeground,
    overflowWrap: "anywhere",
  },
  // The button keeps its dense hit target. Only the visible outline shrinks.
  action: {
    minWidth: "var(--control-height-touch)",
    maxWidth: "100%",
    paddingLeft: 0,
    paddingRight: 0,
    backgroundColor: { default: "transparent", ":hover": "transparent", ":active": "transparent" },
    borderRadius: "var(--corner-md)",
    fontSize: "var(--text-xs)",
    lineHeight: 1.5,
    whiteSpace: "normal",
    overflowWrap: "anywhere",
  },
  actionLabel: {
    paddingBlock: "0.25rem",
    paddingInline: "0.625rem",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.borderStrong,
    borderRadius: "var(--corner-md)",
    backgroundColor: {
      default: colors.surface,
      [stylex.when.ancestor(":hover")]: colors.muted,
      [stylex.when.ancestor(":active")]: colors.mutedActive,
    },
  },
  timer: {
    position: "absolute",
    pointerEvents: "none",
    insetInline: 0,
    bottom: 0,
    height: 2,
    backgroundColor: "currentColor",
    transformOrigin: "left",
    animationName: countdown,
    animationTimingFunction: "linear",
    animationFillMode: "forwards",
    display: { default: "block", [media.reduceMotion]: "none" },
  },
  duration: (ms: number) => ({ animationDuration: `${ms}ms` }),
  paused: {
    animationPlayState: "paused",
  },
  close: {
    display: "inline-flex",
    width: "var(--control-height-touch)",
    height: "var(--control-height-touch)",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: "var(--corner-lg)",
    borderWidth: 0,
    padding: 0,
    cursor: "pointer",
    color: {
      default: colors.mutedForeground,
      ":hover": colors.foreground,
    },
    backgroundColor: {
      default: "transparent",
      ":hover": colors.muted,
    },
    transitionProperty: "color, background-color",
    transitionDuration: "var(--duration-fast)",
    transitionTimingFunction: "var(--ease-emphasized)",
  },
  closeIcon: {
    width: "1rem",
    height: "1rem",
  },
});

export type ToastVariant = "default" | "success" | "warning" | "destructive";

export type ToastAction = {
  readonly label: string;
  readonly onClick: () => void;
};

export type ToastOptions = {
  /** Short outcome, sentence case: «Enlace copiado», «Cambios guardados». */
  readonly title: string;
  readonly description?: string;
  readonly variant?: ToastVariant;
  /** One optional follow-up such as «Deshacer». The toast stays longer when it has one. */
  readonly action?: ToastAction;
  /**
   * Reusing an id replaces the visible toast in place and restarts its timer, so repeating an
   * action (copying the same link twice) never stacks duplicates.
   */
  readonly id?: string;
  /** Milliseconds before it closes; `0` keeps it until dismissed. */
  readonly timeout?: number;
};

type ToastData = { readonly variant: ToastVariant };

const VARIANT_ICON = {
  default: InfoIcon,
  success: CheckCircleIcon,
  warning: WarningIcon,
  destructive: WarningCircleIcon,
} as const satisfies Record<ToastVariant, Icon>;

const ACTION_TIMEOUT = 8000;

/**
 * Hosts the app's toasts. Mount it once around the app: the viewport is a polite live region
 * (Base UI), so a toast is announced exactly once. Do not mirror its text in `LiveStatusRegion`.
 */
export function ToastProvider({
  children,
  label,
  closeLabel,
  timeout = 5000,
  limit = 3,
}: {
  readonly children?: ReactNode;
  /** Accessible name of the notifications region, localized by the app. */
  readonly label: string;
  /** Accessible name of each toast's close button. */
  readonly closeLabel: string;
  readonly timeout?: number;
  readonly limit?: number;
}) {
  return (
    <ToastPrimitive.Provider limit={limit} timeout={timeout}>
      {children}
      <ToastPrimitive.Portal>
        <ToastPrimitive.Viewport
          aria-label={label}
          data-slot="toast-viewport"
          {...applyProps(undefined, undefined, styles.viewport)}
        >
          <ToastList closeLabel={closeLabel} />
        </ToastPrimitive.Viewport>
      </ToastPrimitive.Portal>
    </ToastPrimitive.Provider>
  );
}

function ToastList({ closeLabel }: { readonly closeLabel: string }) {
  const { toasts } = ToastPrimitive.useToastManager<ToastData>();
  return toasts.map((toast) => {
    const variant = toast.data?.variant ?? "default";
    const VariantIcon = VARIANT_ICON[variant];
    return (
      <ToastPrimitive.Root
        data-slot="toast"
        data-variant={variant}
        key={toast.id}
        swipeDirection={["down", "right"]}
        toast={toast}
        {...applyProps(undefined, undefined, styles.root, elevation.md, focusRing.outset)}
      >
        <span aria-hidden="true" {...applyStyles(styles.badge, styles[variant])}>
          <VariantIcon {...applyStyles(styles.icon, variant === "success" && motion.confirm)} />
        </span>
        <div {...applyStyles(styles.content, toast.actionProps && styles.withAction)}>
          <div {...applyStyles(styles.copy)}>
            <ToastPrimitive.Title {...applyProps(undefined, undefined, styles.title)} />
            {toast.description ? (
              <ToastPrimitive.Description
                {...applyProps(undefined, undefined, styles.description)}
              />
            ) : null}
          </div>
          {toast.actionProps ? (
            <ToastPrimitive.Action
              render={(props) => (
                <Button {...props} className={styles.action} dense variant="ghost">
                  <span {...applyStyles(styles.actionLabel)}>{props.children}</span>
                </Button>
              )}
            />
          ) : null}
        </div>
        <ToastPrimitive.Close
          aria-label={closeLabel}
          {...applyProps(undefined, undefined, styles.close, focusRing.inset)}
        >
          <XIcon aria-hidden="true" {...applyProps(undefined, undefined, styles.closeIcon)} />
        </ToastPrimitive.Close>
        {toast.actionProps && toast.timeout && toast.timeout > 0 ? (
          <ActionTimer key={toast.updateKey} duration={toast.timeout} variant={variant} />
        ) : null}
      </ToastPrimitive.Root>
    );
  });
}

function subscribeToFocus(notify: () => void) {
  window.addEventListener("focus", notify);
  window.addEventListener("blur", notify);
  return () => {
    window.removeEventListener("focus", notify);
    window.removeEventListener("blur", notify);
  };
}

function ActionTimer({ duration, variant }: { duration: number; variant: ToastVariant }) {
  // Base UI owns dismissal. It pauses on window blur as well as stack expansion.
  const focused = useSyncExternalStore(
    subscribeToFocus,
    () => document.hasFocus(),
    () => true,
  );
  return (
    <span
      aria-hidden="true"
      data-slot="toast-timer"
      {...applyStyles(
        styles.timer,
        styles.duration(duration),
        styles[variant],
        !focused && styles.paused,
      )}
    />
  );
}

/**
 * Shows short, transient feedback: a copied link, a saved form. Field errors stay next to their
 * control and blocking failures stay inline; a toast never replaces them.
 */
export function useToast() {
  const manager = ToastPrimitive.useToastManager<ToastData>();
  return {
    show({ title, description, variant = "default", action, id, timeout }: ToastOptions): string {
      return manager.add({
        id,
        title,
        description,
        timeout: timeout ?? (action ? ACTION_TIMEOUT : undefined),
        // Danger is announced assertively; everything else waits for the reader to pause.
        priority: variant === "destructive" ? "high" : "low",
        data: { variant },
        actionProps: action ? { children: action.label, onClick: action.onClick } : undefined,
      });
    },
    close(id?: string) {
      manager.close(id);
    },
  };
}
