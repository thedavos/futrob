import { useExternalSync } from "@futrob/ui";
import type { ClockPort } from "@futrob/shared-kernel";
import type { QueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { resetOptimisticQueryPatches } from "./patch-query-data.ts";

const IDENTITY_CHANNEL = "futrob:identity-changed";
/** Changes whenever an identity change ends, in any tab of this browser profile. */
const EPOCH_KEY = "futrob:identity-epoch";
/** One key per identity change still running, so concurrent changes never overwrite each other. */
const PENDING_PREFIX = "futrob:identity-pending:";
/**
 * A change still marked pending after this long lost its tab mid-request. Its outcome is
 * unknown, so the next session check settles it as a change.
 */
export const IDENTITY_CHANGE_ABANDONED_AFTER_MS = 2 * 60_000;

/**
 * A channel message names the change that ended and the epoch it wrote, `null` when the
 * server refused it. Anything else is read as a change.
 */
const channelNotice = z
  .object({ transition: z.string(), epoch: z.string().nullable() })
  .nullable()
  .catch(null);

/** Heard when an identity change ends. `changed: false` when it left the session as it was. */
export type IdentityNotice = { readonly changed: boolean };

const systemClock: ClockPort = { now: () => new Date() };

/**
 * What this browser says about the signed-in identity. `epoch` is `null` when none was ever
 * written; `pending` while a sign-in, sign-up or sign-out may still be moving the cookie.
 */
export type IdentityEpoch = { readonly epoch: string | null; readonly pending: boolean };

/** The shared identity epoch, or `undefined` when storage can't be read. Never writes. */
export function readIdentityEpoch(): IdentityEpoch | undefined {
  try {
    const storage = window.localStorage;
    return { epoch: storage.getItem(EPOCH_KEY), pending: pendingKeys(storage).length > 0 };
  } catch {
    return undefined;
  }
}

/**
 * The epoch a session check about to start belongs to. Writes the first epoch if there is
 * none, and settles changes whose tab never finished them.
 */
export function ensureIdentityEpoch(clock: ClockPort = systemClock): IdentityEpoch | undefined {
  try {
    const storage = window.localStorage;
    const now = clock.now().getTime();
    const abandoned = pendingKeys(storage).filter(
      (key) => !(now - Number(storage.getItem(key)) < IDENTITY_CHANGE_ABANDONED_AFTER_MS),
    );
    if (abandoned.length > 0) {
      storage.setItem(EPOCH_KEY, newEpoch());
      for (const key of abandoned) storage.removeItem(key);
    }
    if (storage.getItem(EPOCH_KEY) === null) storage.setItem(EPOCH_KEY, newEpoch());
    return readIdentityEpoch();
  } catch {
    return undefined;
  }
}

const identityPurgeHooks = new WeakMap<QueryClient, Set<() => void>>();
const globalIdentityPurgeHooks = new Set<() => void>();

/** Runs `hook` whenever `purgeCachedIdentity` clears any client (e.g. module-level single-flight caches). */
export function onAnyIdentityPurge(hook: () => void): () => void {
  globalIdentityPurgeHooks.add(hook);
  return () => {
    globalIdentityPurgeHooks.delete(hook);
  };
}

/**
 * Runs `hook` each time `purgeCachedIdentity` drops this client's answers, before it drops
 * them: the persisted copy of the cache (IndexedDB) is purged in the same task as memory.
 */
export function onIdentityPurge(queryClient: QueryClient, hook: () => void): () => void {
  const hooks = identityPurgeHooks.get(queryClient) ?? new Set();
  identityPurgeHooks.set(queryClient, hooks);
  hooks.add(hook);
  return () => {
    hooks.delete(hook);
  };
}

/**
 * Cancels the reads still in flight and drops every cached answer, so nothing read for the
 * previous session lands or renders. Active queries go back to loading. Except for guarded reads, they refetch under
 * the session cookie the tab now shares. Persisted answers go first, so no refetch can be
 * written back under the previous session.
 */
export function purgeCachedIdentity(queryClient: QueryClient): void {
  for (const hook of identityPurgeHooks.get(queryClient) ?? []) hook();
  for (const hook of globalIdentityPurgeHooks) hook();
  resetOptimisticQueryPatches(queryClient);
  void queryClient.cancelQueries();
  // Reset privileged reads in place without refetching them under the new cookie.
  // Removing an observed query here could recreate it before the gate unmounts.
  const guarded = queryClient.getQueryCache().findAll({
    predicate: (query) => query.meta?.requiresFreshAccess === true,
  });
  for (const query of guarded) query.reset();
  void queryClient.resetQueries({ predicate: (query) => query.meta?.requiresFreshAccess !== true });
}

export type IdentityTransition = {
  /**
   * Ends the change. `changed: false` only when the server certainly refused it (a wrong
   * password); any other ending, a network failure included, counts as a change.
   */
  readonly finish: (outcome?: { readonly changed: boolean }) => void;
};

/**
 * Marks an identity change as running before its request leaves, so no tab trusts its last
 * check while the cookie may be moving. Call `finish` once the request settles.
 */
export function beginIdentityChange(
  queryClient: QueryClient,
  clock: ClockPort = systemClock,
): IdentityTransition {
  const transition = newEpoch();
  const key = `${PENDING_PREFIX}${transition}`;
  try {
    window.localStorage.setItem(key, String(clock.now().getTime()));
  } catch {
    // Tabs that can't read storage either never trust their last check.
  }
  let finished = false;
  return {
    finish: ({ changed } = { changed: true }) => {
      if (finished) return;
      finished = true;
      const epoch = newEpoch();
      try {
        // The new epoch lands before the marker goes, so no moment shows the old epoch settled.
        if (changed) window.localStorage.setItem(EPOCH_KEY, epoch);
        window.localStorage.removeItem(key);
      } catch {
        // Same as above: without storage, other tabs check the session every time.
      }
      if (changed) purgeCachedIdentity(queryClient);
      // Refused changes are announced too: a tab waiting on this one checks the session again.
      const channel = new BroadcastChannel(IDENTITY_CHANNEL);
      channel.postMessage({ transition, epoch: changed ? epoch : null });
      channel.close();
    },
  };
}

/**
 * Runs a sign-in, sign-up, sign-out or session rotation as an identity change. `unchanged`
 * tells, from its result, when the signed-in account is certainly the same (the server
 * refused it, or only rotated the cookie); a thrown error always counts as a change.
 */
export async function changeIdentity<T>(
  queryClient: QueryClient,
  operation: () => Promise<T>,
  unchanged: (result: T) => boolean = () => false,
): Promise<T> {
  const transition = beginIdentityChange(queryClient);
  let changed = true;
  try {
    const result = await operation();
    changed = !unchanged(result);
    return result;
  } finally {
    transition.finish({ changed });
  }
}

/**
 * Runs `listener` when an identity change ends in another tab, refused ones included. The
 * storage events and the channel each carry it; `listener` hears the first of them. A hidden
 * or suspended tab may hear it late or never.
 */
export function listenForIdentityChanges(listener: (notice: IdentityNotice) => void): () => void {
  // Transition ids and epochs already heard; each change brings both, by up to three routes.
  const heard: string[] = [];
  function hear(tokens: readonly string[], notice: IdentityNotice) {
    if (tokens.some((token) => heard.includes(token))) return;
    heard.push(...tokens);
    heard.splice(0, Math.max(0, heard.length - 32));
    listener(notice);
  }
  function onStorage(event: StorageEvent) {
    // `key === null` is storage being cleared, epoch included.
    if (event.key === null) {
      hear([], { changed: true });
    } else if (event.key === EPOCH_KEY && event.oldValue !== null && event.newValue !== null) {
      // The first epoch ever written starts the record; it doesn't end a change.
      hear([event.newValue], { changed: true });
    } else if (event.key.startsWith(PENDING_PREFIX) && event.newValue === null) {
      hear([event.key.slice(PENDING_PREFIX.length)], { changed: false });
    }
  }
  const channel = new BroadcastChannel(IDENTITY_CHANNEL);
  channel.onmessage = (event) => {
    const notice = channelNotice.parse(event.data);
    if (notice === null) {
      hear([], { changed: true });
      return;
    }
    const tokens = notice.epoch === null ? [notice.transition] : [notice.transition, notice.epoch];
    hear(tokens, { changed: notice.epoch !== null });
  };
  window.addEventListener("storage", onStorage);
  return () => {
    channel.close();
    window.removeEventListener("storage", onStorage);
  };
}

/** Keeps this tab's cache in step with identity changes made in other tabs. */
export function useForgetIdentityFromOtherTabs(queryClient: QueryClient): void {
  useExternalSync(
    () =>
      listenForIdentityChanges(({ changed }) => {
        if (changed) purgeCachedIdentity(queryClient);
      }),
    [queryClient],
  );
}

function pendingKeys(storage: Storage): string[] {
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (key?.startsWith(PENDING_PREFIX)) keys.push(key);
  }
  return keys;
}

function newEpoch(): string {
  return crypto.randomUUID();
}
