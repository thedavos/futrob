"use client";

import type { ReactNode } from "react";
import { Toast as ToastPrimitive } from "@base-ui/react/toast";
import {
  CheckCircleIcon,
  InfoIcon,
  WarningCircleIcon,
  WarningIcon,
  XIcon,
} from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";

import { applyProps } from "#styles/apply";
import { elevation } from "#styles/elevation";
import { media } from "#styles/media.stylex";
import { colors, z } from "#styles/tokens.stylex";
import type { Icon } from "#lib/icon";
import { Button } from "../button.tsx";

const styles = stylex.create({
  viewport: {
    position: "fixed",
    zIndex: z.toast,
    insetInlineStart: { default: "1rem", [media.sm]: "auto" },
    insetInlineEnd: "1rem",
    bottom: "calc(1rem + env(safe-area-inset-bottom))",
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
    alignItems: "start",
    columnGap: "0.75rem",
    paddingBlock: "0.75rem",
    paddingInlineStart: "1rem",
    paddingInlineEnd: "0.25rem",
    borderRadius: "var(--corner-xl)",
    backgroundColor: colors.popover,
    color: colors.popoverForeground,
    pointerEvents: "auto",
    transitionProperty: "opacity, translate",
    transitionDuration: "var(--duration-normal)",
    transitionTimingFunction: "var(--ease-emphasized)",
    outlineWidth: 0,
    outlineStyle: "none",
    boxShadow: {
      default: null,
      ":focus-visible": "0 0 0 2px color-mix(in oklab, var(--ring) 25%, transparent)",
    },
  },
  icon: {
    width: "1.25rem",
    height: "1.25rem",
    // Centers the icon on the title's first line inside the 44 px row of the close button.
    marginTop: "0.6875rem",
    flexShrink: 0,
  },
  default: { color: colors.mutedForeground },
  success: { color: colors.success },
  warning: { color: colors.warning },
  destructive: { color: colors.danger },
  copy: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: "0.25rem",
    minWidth: 0,
    paddingBlock: "0.625rem",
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
  action: {
    marginTop: "0.5rem",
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
    transitionDuration: "var(--duration-normal)",
    transitionTimingFunction: "var(--ease-emphasized)",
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
        {...applyProps(undefined, undefined, styles.root, elevation.md)}
      >
        <VariantIcon
          aria-hidden="true"
          {...applyProps(undefined, undefined, styles.icon, styles[variant])}
        />
        <div {...applyProps(undefined, undefined, styles.copy)}>
          <ToastPrimitive.Title {...applyProps(undefined, undefined, styles.title)} />
          {toast.description ? (
            <ToastPrimitive.Description {...applyProps(undefined, undefined, styles.description)} />
          ) : null}
          {toast.actionProps ? (
            <ToastPrimitive.Action
              render={<Button className={styles.action} dense variant="outline" />}
            />
          ) : null}
        </div>
        <ToastPrimitive.Close
          aria-label={closeLabel}
          {...applyProps(undefined, undefined, styles.close)}
        >
          <XIcon aria-hidden="true" {...applyProps(undefined, undefined, styles.closeIcon)} />
        </ToastPrimitive.Close>
      </ToastPrimitive.Root>
    );
  });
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
