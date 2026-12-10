import type { MouseEvent, ReactNode } from "react";
import { useRouter } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import {
  AdaptiveDialog,
  AdaptiveDialogBody,
  AdaptiveDialogContent,
  AdaptiveDialogDescription,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
  type AdaptiveDialogContentProps,
} from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import {
  DirtyFormScopeProvider,
  useChildDirtyFormScope,
} from "@/shared/presentation/forms/dirty-form-guard.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { ProfileContent, useProfileStates, type ProfileStates } from "./profile-content.tsx";

const styles = stylex.create({
  popup: { maxWidth: { default: "none", [media.md]: "36rem" } },
  body: { display: "flex", flexDirection: "column", gap: "2rem" },
});

type ProfileDialogProps = {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Runs when a shortcut navigates away, before the overlay closes. */
  readonly onNavigate?: () => void;
  readonly finalFocus?: AdaptiveDialogContentProps["finalFocus"];
};

/** Profile from the account menu: the content of `/player/profile`, without leaving the page. */
export function ProfileDialog(props: ProfileDialogProps) {
  return (
    <ProfileDialogFrame {...props}>
      {(onNavigate) => (
        // Mounted only while open, so the profile queries never run behind a closed menu.
        <ConnectedProfileContent onNavigate={onNavigate} />
      )}
    </ProfileDialogFrame>
  );
}

/** The overlay with fixed states instead of the live queries, for stories and tests. */
export function ProfileDialogView({
  identity,
  accounts,
  ...props
}: ProfileDialogProps & ProfileStates) {
  return (
    <ProfileDialogFrame {...props}>
      {(onNavigate) => (
        <ProfileContent accounts={accounts} identity={identity} onNavigate={onNavigate} />
      )}
    </ProfileDialogFrame>
  );
}

type ShortcutHandler = (event: MouseEvent<HTMLAnchorElement>) => void;

/**
 * Escape, the backdrop, the close button and a shortcut all leave the overlay. With an unsaved
 * name they ask first, and a shortcut only navigates once the edit is discarded.
 */
function ProfileDialogFrame({
  open,
  onOpenChange,
  onNavigate,
  finalFocus,
  children,
}: ProfileDialogProps & { readonly children: (onNavigate: ShortcutHandler) => ReactNode }) {
  const { t } = useI18n();
  const scope = useChildDirtyFormScope();
  const router = useRouter({ warn: false });

  function leave() {
    onNavigate?.();
    onOpenChange(false);
  }

  const followShortcut: ShortcutHandler = (event) => {
    if (!scope.isDirty()) {
      leave();
      return;
    }
    // Closing first would unmount the editor and its guard, so the draft would vanish unasked.
    event.preventDefault();
    const href = event.currentTarget.getAttribute("href");
    // Another page also leaves the page's own forms behind: one question covers all of them.
    const afterDiscard =
      href && router && leavesPage(href, router.state.location.pathname)
        ? scope.store.afterDiscardAll
        : scope.afterDiscard;
    afterDiscard(() => {
      leave();
      if (href && router) void router.navigate({ href, ignoreBlocker: true });
    });
  };

  return (
    <AdaptiveDialog
      onOpenChange={(next) => {
        if (next) onOpenChange(true);
        else scope.afterDiscard(() => onOpenChange(false));
      }}
      open={open}
    >
      <AdaptiveDialogContent
        closeLabel={t("account.close")}
        className={styles.popup}
        finalFocus={finalFocus}
      >
        <AdaptiveDialogHeader>
          <AdaptiveDialogTitle>{t("profile.title")}</AdaptiveDialogTitle>
          <AdaptiveDialogDescription>{t("profile.description")}</AdaptiveDialogDescription>
        </AdaptiveDialogHeader>
        <AdaptiveDialogBody className={styles.body}>
          <DirtyFormScopeProvider scope={scope}>{children(followShortcut)}</DirtyFormScopeProvider>
        </AdaptiveDialogBody>
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}

function leavesPage(href: string, pathname: string): boolean {
  return new URL(href, window.location.origin).pathname !== pathname;
}

function ConnectedProfileContent({ onNavigate }: { readonly onNavigate: ShortcutHandler }) {
  return <ProfileContent {...useProfileStates()} onNavigate={onNavigate} />;
}
