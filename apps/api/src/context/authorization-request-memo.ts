import { AsyncLocalStorage } from "node:async_hooks";
import type { MiddlewareHandler } from "hono";

/**
 * Authority resolved for one `(actor, scope)` during one HTTP request, so a request that
 * decides several permissions on the same scope reads Postgres once (ADR-0017). Values are
 * opaque here; the contextual authorization adapter owns their shape.
 */
export type AuthorizationRequestMemo = Map<string, Promise<unknown>>;

const memoStorage = new AsyncLocalStorage<AuthorizationRequestMemo>();

/** Methods that never change access, so authority read early stays valid to the end. */
const READ_ONLY_METHODS = new Set(["GET", "HEAD"]);

export function runWithAuthorizationRequestMemo<T>(operation: () => T): T {
  return memoStorage.run(new Map(), operation);
}

export function currentAuthorizationRequestMemo(): AuthorizationRequestMemo | undefined {
  return memoStorage.getStore();
}

/**
 * Opens a memo for read-only requests only. A request that writes could change an actor's
 * memberships, rosters, entries or grants between two decisions, so it always resolves
 * from Postgres.
 */
export function authorizationRequestMemoMiddleware(): MiddlewareHandler {
  return (c, next) =>
    READ_ONLY_METHODS.has(c.req.method) ? runWithAuthorizationRequestMemo(next) : next();
}
