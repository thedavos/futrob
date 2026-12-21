import * as stylex from "@stylexjs/stylex";
import { DotsThreeIcon } from "@phosphor-icons/react";
import {
  ActionBar,
  ActionBarEnd,
  ActionBarStart,
  AdaptiveDialog,
  AdaptiveDialogBody,
  AdaptiveDialogContent,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
  AdaptiveDialogTrigger,
  applyStyles,
  Button,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { splitShellBarActions, type ShellBarAction } from "./shell-bar-actions.ts";

const styles = stylex.create({
  // The bar joins the shell's own flex layout; the wrapper only decides whether it shows.
  visible: { display: "contents" },
  hidden: { display: "none" },
  // Shell commands live in the top command bar from `md`, so the bar shows only below it.
  belowMd: { display: { default: "contents", [media.md]: "none" } },
  navigationBar: {
    backgroundColor: colors.sidebar,
    paddingInline: "0.25rem",
    paddingBlock: "0.25rem",
    paddingBottom: "calc(0.375rem + env(safe-area-inset-bottom))",
    gap: 0,
  },
  full: { width: "100%" },
  slot: { display: "contents" },
  shellActions: {
    display: { default: "flex", [media.md]: "none" },
    flexShrink: 0,
    alignItems: "center",
    gap: "0.5rem",
  },
  overflowList: {
    display: "flex",
    flexDirection: "column",
    gap: "0.5rem",
  },
  overflowItem: {
    width: "100%",
    justifyContent: "flex-start",
  },
});

type Slots = { readonly start: HTMLElement | null; readonly end: HTMLElement | null };

type ShellActionBarContextValue = {
  readonly slots: Slots;
  readonly setStart: (node: HTMLElement | null) => void;
  readonly setEnd: (node: HTMLElement | null) => void;
  readonly pageActions: number;
  /** Ref callback for a page's portaled actions: counts it while it is mounted. */
  readonly registerPage: (node: HTMLElement | null) => (() => void) | undefined;
};

const ShellActionBarContext = createContext<ShellActionBarContextValue | null>(null);

/**
 * Owns the single bottom action bar of the shell. Pages render their controls with
 * `ShellActionBarPortal`, so the controls stay ordinary React children of the page (live
 * props, no copied nodes in shell state) while the bar sits below the scrolling main area.
 * The shell adds its contextual commands below `md`, where the top command bar is hidden.
 */
export function ShellActionBarProvider({ children }: { readonly children: ReactNode }) {
  const [start, setStart] = useState<HTMLElement | null>(null);
  const [end, setEnd] = useState<HTMLElement | null>(null);
  const [pageActions, setPageActions] = useState(0);
  const [registerPage] = useState(() => (node: HTMLElement | null) => {
    if (!node) return undefined;
    setPageActions((count) => count + 1);
    return () => {
      setPageActions((count) => count - 1);
    };
  });
  return (
    <ShellActionBarContext.Provider
      value={{ slots: { start, end }, setStart, setEnd, pageActions, registerPage }}
    >
      {children}
    </ShellActionBarContext.Provider>
  );
}

function useShellActionBarContext(component: string): ShellActionBarContextValue {
  const context = useContext(ShellActionBarContext);
  if (!context) throw new Error(`${component} must be used within ShellActionBarProvider`);
  return context;
}

/** During editing, keep navigation in the header so page controls have the entire bar. */
export function MobilePageMenu({ children }: { readonly children: ReactNode }) {
  const { pageActions } = useShellActionBarContext("MobilePageMenu");
  return pageActions > 0 ? children : null;
}

// The toast portal lives outside the shell. Observe the bar itself so wrapping,
// its responsive display and the safe area are all reflected in the same inset.
function reserveToastSpace(bar: HTMLDivElement | null) {
  if (!bar || !globalThis.ResizeObserver) return;
  const root = bar.ownerDocument.documentElement;
  const observer = new ResizeObserver(() => {
    root.style.setProperty("--toast-bottom-inset", `${bar.offsetHeight}px`);
  });
  observer.observe(bar, { box: "border-box" });
  return () => {
    observer.disconnect();
    root.style.removeProperty("--toast-bottom-inset");
  };
}

/**
 * The bottom action bar, placed where it belongs in the shell layout. Page actions take
 * priority: while a page registers them, every shell command moves into `⋯`. Without page
 * actions the first shell command stays visible and only the rest go into `⋯`, so the
 * overflow appears only when there are real secondary actions.
 */
export function ShellActionBarHost({
  shellActions = [],
  mobileNavigation,
}: {
  readonly mobileNavigation?: ReactNode;
  /** The shell's contextual commands, the same ones the desktop command bar shows. */
  readonly shellActions?: readonly ShellBarAction[];
}) {
  const { setStart, setEnd, pageActions } = useShellActionBarContext("ShellActionBarHost");
  const hasPageActions = pageActions > 0;
  const { primary, secondary } = splitShellBarActions(shellActions, hasPageActions);
  const showNavigation = !!mobileNavigation && !hasPageActions && shellActions.length === 0;
  const visibility = hasPageActions
    ? styles.visible
    : shellActions.length > 0 || mobileNavigation
      ? styles.belowMd
      : styles.hidden;

  return (
    <div data-slot="shell-action-bar-host" {...applyStyles(visibility)}>
      <ActionBar ref={reserveToastSpace} className={showNavigation && styles.navigationBar}>
        <ActionBarStart ref={setStart} className={showNavigation && styles.full}>
          {!hasPageActions ? mobileNavigation : null}
        </ActionBarStart>
        <ActionBarEnd className={showNavigation && styles.hidden}>
          <div ref={setEnd} {...applyStyles(styles.slot)} />
          {primary || secondary.length > 0 ? (
            <div data-slot="shell-action-bar-commands" {...applyStyles(styles.shellActions)}>
              {primary ? (
                <Button
                  dense
                  disabled={primary.disabled}
                  onClick={primary.onSelect}
                  type="button"
                  variant={primary.variant === "default" ? "default" : "outline"}
                >
                  {primary.label}
                </Button>
              ) : null}
              {secondary.length > 0 ? <ShellActionOverflow actions={secondary} /> : null}
            </div>
          ) : null}
        </ActionBarEnd>
      </ActionBar>
    </div>
  );
}

/** `⋯`: the secondary shell commands in the adaptive overlay (bottom sheet below `md`). */
export function ShellActionOverflow({ actions }: { readonly actions: readonly ShellBarAction[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <AdaptiveDialog onOpenChange={setOpen} open={open}>
      <AdaptiveDialogTrigger
        aria-label={t("shell.actions.more")}
        render={<Button dense size="icon" type="button" variant="secondary" />}
      >
        <DotsThreeIcon aria-hidden="true" size={20} />
      </AdaptiveDialogTrigger>
      <AdaptiveDialogContent closeLabel={t("common.close")}>
        <AdaptiveDialogHeader>
          <AdaptiveDialogTitle>{t("shell.actions.more")}</AdaptiveDialogTitle>
        </AdaptiveDialogHeader>
        <AdaptiveDialogBody>
          <div {...applyStyles(styles.overflowList)}>
            {actions.map((action) => (
              <Button
                disabled={action.disabled}
                key={action.id}
                onClick={() => {
                  setOpen(false);
                  action.onSelect();
                }}
                type="button"
                className={styles.overflowItem}
                variant="ghost"
              >
                {action.label}
              </Button>
            ))}
          </div>
        </AdaptiveDialogBody>
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}

/**
 * Renders the page's actions into the shell action bar while the page is mounted. Renders
 * nothing outside a provider or before the host mounts (SSR and first client render).
 */
export function ShellActionBarPortal({
  start,
  end,
}: {
  readonly start?: ReactNode;
  readonly end?: ReactNode;
}) {
  const context = useContext(ShellActionBarContext);
  const endSlot = context?.slots.end;
  if (!context || !endSlot) return null;
  const startSlot = context.slots.start;
  return (
    <>
      {createPortal(
        <div data-slot="page-actions" ref={context.registerPage} {...applyStyles(styles.slot)}>
          {end}
        </div>,
        endSlot,
      )}
      {start && startSlot ? createPortal(start, startSlot) : null}
    </>
  );
}

const BELOW_MD = "(width < 48rem)";
function subscribeToBarWidth(notify: () => void) {
  const mediaQuery = window.matchMedia?.(BELOW_MD);
  if (!mediaQuery) return () => {};
  mediaQuery.addEventListener("change", notify);
  return () => mediaQuery.removeEventListener("change", notify);
}

export function useCompactActionBar() {
  return useSyncExternalStore(
    subscribeToBarWidth,
    () => window.matchMedia?.(BELOW_MD).matches ?? false,
    () => false,
  );
}

/** One focusable command, inline on desktop or when there is no shell host. */
export function MobileShellAction({ children }: { readonly children: ReactNode }) {
  const context = useContext(ShellActionBarContext);
  const narrow = useCompactActionBar();
  return narrow && context?.slots.end ? <ShellActionBarPortal end={children} /> : children;
}
