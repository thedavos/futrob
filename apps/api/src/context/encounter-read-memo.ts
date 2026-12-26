import { AsyncLocalStorage } from "node:async_hooks";
import type { EncounterScheduleSnapshot } from "@futrob/results";
import type { EncounterId } from "@futrob/shared-kernel";
import type { MiddlewareHandler } from "hono";

/** Encounter snapshots of one HTTP request, so its use cases read each Encounter once. */
export type EncounterReadMemo = Map<EncounterId, Promise<EncounterScheduleSnapshot | null>>;

const memoStorage = new AsyncLocalStorage<EncounterReadMemo>();

export function runWithEncounterReadMemo<T>(operation: () => T): T {
  return memoStorage.run(new Map(), operation);
}

export function currentEncounterReadMemo(): EncounterReadMemo | undefined {
  return memoStorage.getStore();
}

/**
 * Opens a memo for GET and HEAD only. A request that writes re-reads the Encounter on
 * purpose, to notice a schedule or club change made while it worked.
 */
export function encounterReadMemoMiddleware(): MiddlewareHandler {
  return (c, next) =>
    c.req.method === "GET" || c.req.method === "HEAD" ? runWithEncounterReadMemo(next) : next();
}
