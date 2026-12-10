import { Panic, type ActorId, type AuthorizationScope } from "@futrob/shared-kernel";
import { isInPgTransaction } from "@/adapters/persistence/pg-transaction.ts";
import {
  currentAuthorizationRequestMemo,
  type AuthorizationRequestMemo,
} from "@/context/authorization-request-memo.ts";

/**
 * The read-only request's memo, or none inside a transaction: a decision there must see the
 * transaction's own writes and snapshot, which a memo filled before it would hide.
 */
export function openAuthorizationRequestMemo(): AuthorizationRequestMemo | undefined {
  return isInPgTransaction() ? undefined : currentAuthorizationRequestMemo();
}

/**
 * Inside a transaction every read shares its one connection, so starting them together only
 * queues them on it (and pg deprecates overlapping queries on one client).
 */
export function readsMayOverlap(): boolean {
  return !isInPgTransaction();
}

/**
 * Resolves each distinct `(actor, scope)` once: from the memo when it holds one, otherwise
 * in one `load` batch for all the missing scopes. A failed resolution leaves the memo, so a
 * later decision in the same request reads again.
 */
export async function resolveOncePerRequest<T>(
  input: Readonly<{
    memo: AuthorizationRequestMemo | undefined;
    actorId: ActorId;
    scopes: readonly AuthorizationScope[];
    load: (scopes: readonly AuthorizationScope[]) => Promise<readonly T[]>;
  }>,
): Promise<readonly T[]> {
  const { memo } = input;
  const keys = input.scopes.map((scope) => resolutionKey(input.actorId, scope));
  const resolving = new Map<string, Promise<T>>();
  const missing = new Map<string, AuthorizationScope>();
  input.scopes.forEach((scope, index) => {
    const key = keys[index] ?? "";
    // SAFETY: only `resolveOncePerRequest<T>` with the adapter's single `T` writes the memo.
    const memoized = memo?.get(key) as Promise<T> | undefined;
    if (memoized) resolving.set(key, memoized);
    else if (!missing.has(key)) missing.set(key, scope);
  });

  if (missing.size > 0) {
    const batch = input.load([...missing.values()]);
    [...missing.keys()].forEach((key, index) => {
      const resolution = batch.then((loaded) => {
        const value = loaded[index];
        if (value === undefined) throw new Panic("Authorization batch skipped a scope");
        return value;
      });
      resolving.set(key, resolution);
      if (!memo) return;
      memo.set(key, resolution);
      resolution.catch(() => {
        if (memo.get(key) === resolution) memo.delete(key);
      });
    });
  }

  return Promise.all(
    keys.map((key) => {
      const resolution = resolving.get(key);
      if (!resolution) throw new Panic("Authorization scope was not resolved");
      return resolution;
    }),
  );
}

function resolutionKey(actorId: ActorId, scope: AuthorizationScope): string {
  return [
    actorId,
    scope.organizationId ?? "",
    scope.competitionId ?? "",
    scope.teamId ?? "",
    scope.encounterId ?? "",
  ].join("\u0000");
}
