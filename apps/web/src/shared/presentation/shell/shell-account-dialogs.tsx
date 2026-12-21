"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useSidebar } from "@futrob/ui";
import {
  SettingsDialog,
  type AccountSection,
} from "@/modules/identity/presentation/account/settings-dialog.tsx";

/** The account menu entries that open the Account dialog, each on its own section. */
export type ShellAccountDialog = "profile" | "settings";

const DIALOG_SECTIONS = {
  profile: "profile",
  settings: "preferences",
} as const satisfies Record<ShellAccountDialog, AccountSection>;

/** Where an account menu lives: the sidebar, mobile header or navigation sheet. */
export type ShellAccountMenuSurface = "sidebar" | "sheet" | "rail";

interface ShellAccountDialogsValue {
  /** Opens `dialog` and returns focus to `trigger` on `surface` when it closes. */
  readonly open: (
    dialog: ShellAccountDialog,
    trigger: HTMLElement | null,
    surface: ShellAccountMenuSurface,
  ) => void;
  /**
   * Registers a mounted account trigger. A layout change remounts every account menu while the
   * dialog is open; the one on the surface that opened it replaces the disconnected trigger.
   */
  readonly claimTrigger: (trigger: HTMLElement | null, surface: ShellAccountMenuSurface) => void;
}

const ShellAccountDialogsContext = createContext<ShellAccountDialogsValue | null>(null);

/**
 * Owns the Account dialog above the sidebar: saving a sidebar layout remounts the account
 * menu in its new region, and an open dialog has to outlive that move.
 */
export function ShellAccountDialogsProvider({
  children,
  contextLabel,
}: {
  readonly children: ReactNode;
  /** The active space, shown with the account at the foot of the dialog's rail. */
  readonly contextLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  // Kept while the popup animates out, so the closing dialog does not jump sections.
  const [section, setSection] = useState<AccountSection>("preferences");
  const returnFocus = useRef<HTMLElement | null>(null);
  const returnSurface = useRef<ShellAccountMenuSurface | null>(null);
  /** Set when a Profile shortcut navigates: focus then stays on the new page. */
  const navigating = useRef(false);
  const { setOpenMobile } = useSidebar();
  const value = useMemo<ShellAccountDialogsValue>(
    () => ({
      open: (next, trigger, surface) => {
        navigating.current = false;
        returnFocus.current = trigger;
        returnSurface.current = surface;
        setSection(DIALOG_SECTIONS[next]);
        setOpen(true);
      },
      claimTrigger: (trigger, surface) => {
        if (trigger && surface === returnSurface.current && !returnFocus.current?.isConnected) {
          returnFocus.current = trigger;
        }
      },
    }),
    [],
  );

  const onOpenChange = useCallback((next: boolean) => {
    if (!next) setOpen(false);
  }, []);
  const onNavigate = useCallback(() => {
    navigating.current = true;
    setOpenMobile(false);
  }, [setOpenMobile]);
  const finalFocus = useCallback(
    () => (navigating.current ? false : (returnFocus.current ?? true)),
    [],
  );

  return (
    <ShellAccountDialogsContext value={value}>
      {children}
      <SettingsDialog
        contextLabel={contextLabel}
        finalFocus={finalFocus}
        initialSection={section}
        onNavigate={onNavigate}
        onOpenChange={onOpenChange}
        open={open}
      />
    </ShellAccountDialogsContext>
  );
}

export function useShellAccountDialogs(): ShellAccountDialogsValue {
  const value = useContext(ShellAccountDialogsContext);
  if (!value) throw new Error("useShellAccountDialogs must be used within its provider");
  return value;
}
