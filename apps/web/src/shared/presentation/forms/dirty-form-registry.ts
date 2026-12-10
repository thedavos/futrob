/**
 * Which forms on screen hold unsaved edits, and the one pending «discard?» question.
 *
 * Route changes are caught by `useBlocker` inside `DirtyFormGuard`. Some exits never navigate:
 * switching club on `/player`, closing the Profile overlay. Those ask a scope first with
 * `afterDiscard`, which runs the action at once when nothing is dirty.
 */

export interface DirtyFormEntry {
  /** Puts the form back to its last saved values. */
  readonly discard: () => void;
}

interface DiscardPrompt {
  /** The guard that renders the confirmation: the newest entry the question is about. */
  readonly presenter: DirtyFormEntry;
  readonly entries: readonly DirtyFormEntry[];
  readonly resolve: (discarded: boolean) => void;
}

export interface DirtyFormStore {
  readonly subscribe: (listener: () => void) => () => void;
  /** The newest dirty form; only it blocks navigation, so one exit asks once. */
  readonly top: () => DirtyFormEntry | null;
  readonly presenter: () => DirtyFormEntry | null;
  /** Answers the pending question; `true` discards every form it was about. */
  readonly settle: (discarded: boolean) => void;
  /** Leaving the page: every dirty form is left behind. */
  readonly discardAll: () => void;
  readonly add: (entry: DirtyFormEntry) => () => void;
  readonly ask: (entries: readonly DirtyFormEntry[]) => Promise<boolean>;
  /**
   * Runs `action` now when no form is dirty, or after one confirmation that discards them all:
   * for an exit that leaves the page while an overlay holds its own form.
   */
  readonly afterDiscardAll: (action: () => void) => void;
}

export interface DirtyFormScope {
  readonly store: DirtyFormStore;
  readonly register: (entry: DirtyFormEntry) => () => void;
  readonly isDirty: () => boolean;
  /** Runs `action` now when the scope is clean, or after the user agrees to discard. */
  readonly afterDiscard: (action: () => void) => void;
}

export function createDirtyFormStore(): DirtyFormStore {
  const entries: DirtyFormEntry[] = [];
  const listeners = new Set<() => void>();
  let prompt: DiscardPrompt | null = null;

  function emit() {
    for (const listener of listeners) listener();
  }

  function settle(discarded: boolean) {
    const current = prompt;
    if (!current) return;
    prompt = null;
    if (discarded) for (const entry of current.entries) entry.discard();
    current.resolve(discarded);
    emit();
  }

  function ask(scoped: readonly DirtyFormEntry[]): Promise<boolean> {
    if (scoped.length === 0) return Promise.resolve(true);
    // A newer question replaces an unanswered one; the older action does not run.
    settle(false);
    return new Promise((resolve) => {
      prompt = { presenter: scoped.at(-1)!, entries: scoped, resolve };
      emit();
    });
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    top: () => entries.at(-1) ?? null,
    presenter: () => prompt?.presenter ?? null,
    settle,
    discardAll() {
      for (const entry of [...entries]) entry.discard();
    },
    add(entry) {
      entries.push(entry);
      emit();
      return () => {
        const index = entries.indexOf(entry);
        if (index !== -1) entries.splice(index, 1);
        // Its form went away while asking (saved elsewhere, unmounted): nothing left to discard.
        if (prompt?.entries.includes(entry)) settle(false);
        emit();
      };
    },
    ask,
    afterDiscardAll(action) {
      void ask([...entries]).then((discarded) => {
        if (discarded) action();
      });
    },
  };
}

/** A scope sees its own forms; registering also registers with every ancestor. */
export function createDirtyFormScope(
  store: DirtyFormStore,
  parent: DirtyFormScope | null = null,
): DirtyFormScope {
  const own = new Set<DirtyFormEntry>();
  return {
    store,
    register(entry) {
      own.add(entry);
      const unregister = parent ? parent.register(entry) : store.add(entry);
      return () => {
        own.delete(entry);
        unregister();
      };
    },
    isDirty: () => own.size > 0,
    afterDiscard(action) {
      if (own.size === 0) {
        action();
        return;
      }
      void store.ask([...own]).then((discarded) => {
        if (discarded) action();
      });
    },
  };
}

/** The app-wide scope: the workspace selector asks it before switching context. */
export const rootDirtyFormScope = createDirtyFormScope(createDirtyFormStore());
