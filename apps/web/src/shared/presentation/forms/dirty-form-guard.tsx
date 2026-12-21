"use client";

import { NotePencilIcon } from "@phosphor-icons/react";
import {
  createContext,
  useContext,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useBlocker, useRouter } from "@tanstack/react-router";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  useExternalSync,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  createDirtyFormScope,
  rootDirtyFormScope,
  type DirtyFormEntry,
  type DirtyFormScope,
} from "./dirty-form-registry.ts";

const DirtyFormScopeContext = createContext<DirtyFormScope>(rootDirtyFormScope);

/**
 * Gives an overlay its own view of dirty forms, so closing it asks only about the forms inside
 * it. The forms still count for the app-wide scope (workspace switch, route change).
 */
export function DirtyFormScopeProvider({
  scope,
  children,
}: {
  readonly scope: DirtyFormScope;
  readonly children: ReactNode;
}) {
  return <DirtyFormScopeContext.Provider value={scope}>{children}</DirtyFormScopeContext.Provider>;
}

/** A child of the nearest scope, created once for the component's lifetime. */
export function useChildDirtyFormScope(): DirtyFormScope {
  const parent = useContext(DirtyFormScopeContext);
  const [scope] = useState(() => createDirtyFormScope(parent.store, parent));
  return scope;
}

/**
 * Runs an exit that does not change route (switching workspace, closing an overlay) at once when
 * no form is dirty, or after the user confirms discarding the edits.
 */
export function useAfterDiscard(): DirtyFormScope["afterDiscard"] {
  return useContext(DirtyFormScopeContext).afterDiscard;
}

/** Only a different page loses the form; a search change (wizard step, filters) keeps it. */
function leavesPage({
  current,
  next,
}: {
  readonly current: { readonly pathname: string };
  readonly next: { readonly pathname: string };
}) {
  return current.pathname !== next.pathname;
}

/**
 * Confirms before unsaved edits are lost: route changes and Back (router `useBlocker`), reload
 * and tab close (`enableBeforeUnload`, the browser's own prompt) and exits registered through
 * `useAfterDiscard`. Render it inside the form with the form's own `dirty`; `onDiscard` resets
 * the draft to its saved values. A failed save leaves `dirty` true, so the draft stays guarded.
 */
export function DirtyFormGuard({
  dirty,
  onDiscard,
}: {
  readonly dirty: boolean;
  readonly onDiscard?: () => void;
}) {
  const scope = useContext(DirtyFormScopeContext);
  const { store } = scope;
  const discardRef = useRef(onDiscard);
  useExternalSync(() => {
    discardRef.current = onDiscard;
  }, [onDiscard]);
  const [entry] = useState<DirtyFormEntry>(() => ({
    discard: () => discardRef.current?.(),
  }));
  useExternalSync(() => (dirty ? scope.register(entry) : undefined), [dirty, scope, entry]);

  const isTop = useSyncExternalStore(
    store.subscribe,
    () => store.top() === entry,
    () => false,
  );
  const presenting = useSyncExternalStore(
    store.subscribe,
    () => store.presenter() === entry,
    () => false,
  );
  // Forms also render in stories and unit tests without a router; they keep the other exits.
  const router = useRouter({ warn: false });
  const prompt: DiscardPromptProps = {
    open: presenting,
    onKeep: () => store.settle(false),
    onDiscard: () => store.settle(true),
  };
  return router ? (
    <RouteBlockingPrompt blocking={dirty && isTop} prompt={prompt} store={store} />
  ) : (
    <DiscardPrompt {...prompt} />
  );
}

type DiscardPromptProps = {
  readonly open: boolean;
  readonly onKeep: () => void;
  readonly onDiscard: () => void;
};

/** Only the newest dirty form blocks, so one exit asks once. */
function RouteBlockingPrompt({
  blocking,
  prompt,
  store,
}: {
  readonly blocking: boolean;
  readonly prompt: DiscardPromptProps;
  readonly store: DirtyFormScope["store"];
}) {
  const blocker = useBlocker({
    shouldBlockFn: leavesPage,
    enableBeforeUnload: blocking,
    disabled: !blocking,
    withResolver: true,
  });
  if (blocker.status !== "blocked") return <DiscardPrompt {...prompt} />;
  return (
    <DiscardPrompt
      onDiscard={() => {
        blocker.proceed();
        // Leaving the page leaves every dirty form behind.
        store.discardAll();
      }}
      onKeep={blocker.reset}
      open
    />
  );
}

function DiscardPrompt({ open, onKeep, onDiscard }: DiscardPromptProps) {
  const { t } = useI18n();
  return (
    <AlertDialog
      onOpenChange={(next) => {
        if (!next) onKeep();
      }}
      open={open}
    >
      <AlertDialogContent data-slot="dirty-form-guard">
        <AlertDialogHeader icon={<NotePencilIcon size={21} />} tone="danger">
          <AlertDialogTitle>{t("dirtyForm.title")}</AlertDialogTitle>
          <AlertDialogDescription>{t("dirtyForm.description")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel render={<Button dense variant="outline" />}>
            {t("dirtyForm.keep")}
          </AlertDialogCancel>
          <Button dense onClick={onDiscard} type="button" variant="destructive">
            {t("dirtyForm.discard")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
