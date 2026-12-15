import { hashKey, type QueryClient, type QueryKey } from "@tanstack/react-query";

export interface QueryDataPatch<T> {
  readonly apply: (current: T) => T;
  /**
   * Undoes only this patch on the data cached when it fails, copying the touched entity back from
   * `previous`, so a later patch to the same query survives.
   */
  readonly revert: (current: T, previous: T) => T;
}

/**
 * Applies `patch` to one cached query and returns how to undo it. An in-flight fetch of that query
 * is cancelled first so it cannot overwrite the patch, and an uncached query is left alone.
 */
export async function patchQueryData<T>(
  queryClient: QueryClient,
  queryKey: QueryKey,
  patch: QueryDataPatch<T>,
): Promise<() => void> {
  await queryClient.cancelQueries({ queryKey, exact: true });
  const previous = queryClient.getQueryData<T>(queryKey);
  if (previous === undefined) return () => {};
  queryClient.setQueryData<T>(queryKey, patch.apply(previous));
  return () =>
    queryClient.setQueryData<T>(queryKey, (current) =>
      current === undefined ? current : patch.revert(current, previous),
    );
}

export interface OptimisticQueryPatchHandle<T> {
  /** Reverts only this patch, replaying any still-pending overlapping patches on top of `base`. */
  readonly rollback: () => void;
  /**
   * Confirms this patch with the server response (updating the shared base) while preserving
   * any newer in-flight overlapping patches layered above it.
   */
  readonly commit: (confirmed?: T) => void;
}

interface PatchStackEntry<T> {
  readonly id: symbol;
  readonly seq: number;
  readonly apply: (current: T) => T;
}

interface LayeredPatchStack<T> {
  base: T;
  confirmedSeq: number;
  nextSeq: number;
  readonly entries: PatchStackEntry<T>[];
}

const activeStacks = new WeakMap<QueryClient, Map<string, object>>();
const identityGenerations = new WeakMap<QueryClient, number>();

function currentIdentityGeneration(queryClient: QueryClient): number {
  return identityGenerations.get(queryClient) ?? 0;
}

/**
 * Drops all pending optimistic patch stacks for `queryClient` and bumps its session generation so
 * late rollbacks or commits from the previous account cannot write into the next account's cache.
 */
export function resetOptimisticQueryPatches(queryClient: QueryClient): void {
  identityGenerations.set(queryClient, currentIdentityGeneration(queryClient) + 1);
  activeStacks.delete(queryClient);
}

function clientStacks(queryClient: QueryClient): Map<string, object> {
  let map = activeStacks.get(queryClient);
  if (!map) {
    map = new Map();
    activeStacks.set(queryClient, map);
  }
  return map;
}

function getStack<T>(
  stacks: Map<string, object>,
  keyHash: string,
): LayeredPatchStack<T> | undefined {
  // SAFETY: Each `keyHash` corresponds to a single TanStack Query cache entry whose callers share
  // the same cached payload type `T`.
  return stacks.get(keyHash) as LayeredPatchStack<T> | undefined;
}

function setStack<T>(
  stacks: Map<string, object>,
  keyHash: string,
  stack: LayeredPatchStack<T>,
): void {
  stacks.set(keyHash, stack);
}

function replayStack<T>(queryClient: QueryClient, queryKey: QueryKey, stack: LayeredPatchStack<T>) {
  let next = stack.base;
  for (const entry of stack.entries) {
    if (entry.seq <= stack.confirmedSeq) continue;
    next = entry.apply(next);
  }
  queryClient.setQueryData<T>(queryKey, next);
}

/**
 * Layered optimistic patch for low-risk mutations (preferences, draft metadata) that may overlap.
 *
 * Tracks the last confirmed base value plus an ordered stack of in-flight patches for `queryKey`,
 * scoped to the current identity generation:
 * - When an earlier write fails while a later write is still pending, only the failed write is
 *   removed and the remaining patches replay on the confirmed base (surviving intact).
 * - When a newer write confirms before an older overlapping write settles, `confirmedSeq` advances
 *   so the older pending patch (or its late response/failure) cannot overwrite the newer choice.
 * - If every overlapping write fails in any order, the cache returns cleanly to the confirmed base.
 * - If `resetOptimisticQueryPatches` runs (e.g. account change via `purgeCachedIdentity`), stale
 *   handles from the previous identity become no-ops.
 */
export function beginOptimisticQueryPatch<T>(
  queryClient: QueryClient,
  queryKey: QueryKey,
  apply: (current: T) => T,
): OptimisticQueryPatchHandle<T> {
  // Cancels any in-flight fetch synchronously (aborting its signal) so a late read cannot
  // overwrite the optimistic patch while keeping `onMutate` synchronous (zero extra tick).
  void queryClient.cancelQueries({ queryKey, exact: true });
  const generation = currentIdentityGeneration(queryClient);
  const stacks = clientStacks(queryClient);
  const keyHash = hashKey(queryKey);
  const existing = getStack<T>(stacks, keyHash);
  const cached = queryClient.getQueryData<T>(queryKey);

  if (!existing && cached === undefined) {
    return {
      rollback: () => {},
      commit: (confirmed) => {
        if (currentIdentityGeneration(queryClient) !== generation) return;
        if (confirmed !== undefined) {
          queryClient.setQueryData<T>(queryKey, confirmed);
        }
      },
    };
  }

  // SAFETY: Guarded above — either `existing` is defined or `cached` is defined.
  const stack: LayeredPatchStack<T> = existing ?? {
    base: cached as T,
    confirmedSeq: 0,
    nextSeq: 0,
    entries: [],
  };
  if (!existing) setStack(stacks, keyHash, stack);

  const id = Symbol("optimistic-patch");
  stack.nextSeq += 1;
  const seq = stack.nextSeq;
  stack.entries.push({ id, seq, apply });
  replayStack(queryClient, queryKey, stack);

  let settled = false;

  const removeSelf = (): LayeredPatchStack<T> | undefined => {
    if (settled || currentIdentityGeneration(queryClient) !== generation) return undefined;
    settled = true;
    const currentStack = getStack<T>(stacks, keyHash);
    if (!currentStack) return undefined;
    const index = currentStack.entries.findIndex((item) => item.id === id);
    if (index >= 0) currentStack.entries.splice(index, 1);
    return currentStack;
  };

  return {
    rollback: () => {
      const currentStack = removeSelf();
      if (!currentStack) return;
      replayStack(queryClient, queryKey, currentStack);
      if (currentStack.entries.length === 0) stacks.delete(keyHash);
    },
    commit: (confirmed) => {
      if (currentIdentityGeneration(queryClient) !== generation) return;
      const currentStack = removeSelf();
      if (!currentStack) {
        if (confirmed !== undefined) queryClient.setQueryData<T>(queryKey, confirmed);
        return;
      }
      if (seq > currentStack.confirmedSeq) {
        currentStack.confirmedSeq = seq;
        if (confirmed !== undefined) {
          currentStack.base = confirmed;
        }
      }
      replayStack(queryClient, queryKey, currentStack);
      if (currentStack.entries.length === 0) stacks.delete(keyHash);
    },
  };
}
