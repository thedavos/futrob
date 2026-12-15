import { createContext, useContext, useState } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { hasBrowserWindow, useExternalSync } from "@futrob/ui";
import { openIndexedDbQueryStore } from "./persisted-query-store.ts";
import { createQueryPersistence, type QueryPersistence } from "./query-persistence.ts";

/** `null` on the server and in browsers without IndexedDB or BroadcastChannel. */
export const QueryPersistenceContext = createContext<QueryPersistence | null>(null);

/**
 * The tab's query persistence, created once per client and listening for identity purges and
 * other tabs' purges while mounted. Mount it at the root, next to the QueryClientProvider, so
 * a sign-in or sign-out made from a signed-out screen still empties the store.
 */
export function useQueryPersistence(queryClient: QueryClient): QueryPersistence | null {
  const [persistence] = useState(() =>
    hasBrowserWindow() && "indexedDB" in window && "BroadcastChannel" in window
      ? createQueryPersistence({ queryClient, store: openIndexedDbQueryStore(indexedDB) })
      : null,
  );
  // Synchronizes with IndexedDB and BroadcastChannel; server data still loads through Query.
  useExternalSync(() => persistence?.connect(), [persistence]);
  return persistence;
}

/**
 * Restores the confirmed actor's stored answers and keeps storing its allowlisted reads.
 * Render it inside `PrivateContentGate`: its effect runs only while the gate is open, that is
 * once the session and its actor are confirmed, and stops whenever the gate closes.
 */
export function PersistedQueries({ actorId }: { readonly actorId: string | null }) {
  const persistence = useContext(QueryPersistenceContext);
  useExternalSync(
    () => (persistence && actorId ? persistence.start(actorId) : undefined),
    [persistence, actorId],
  );
  return null;
}
