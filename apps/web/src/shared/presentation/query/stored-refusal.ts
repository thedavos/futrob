import { DEFAULT_QUERY_STALE_TIME_MS } from "./create-query-client.ts";
import { readIdentityEpoch } from "./identity-change.ts";
/**
 * Statuses the product API uses as a final answer: missing session, missing permission,
 * or a resource that is not there.
 */
export type AuthoritativeStatus = 401 | 403 | 404;

export type StoredRead<T> =
  | { readonly outcome: "value"; readonly value: T }
  | { readonly outcome: "refused"; readonly status: AuthoritativeStatus };

export function authoritativeStatus(status: number): AuthoritativeStatus | undefined {
  if (status === 401 || status === 403 || status === 404) return status;
  return undefined;
}

/** Called with the identity epoch the refused read started in, `null` when there was none. */
export type UnauthorizedReadListener = (startedInEpoch: string | null) => void;

const unauthorizedListeners = new Set<UnauthorizedReadListener>();

/**
 * Calls `listener` whenever a read stores a `401` as its value. The query cache sees that read
 * as a success, so session-bound caches (IndexedDB persistence) subscribe here to purge. A read
 * may outlive its session (not every reader takes the abort signal), so listeners compare the
 * epoch it started in with their own before purging.
 */
export function onUnauthorizedRead(listener: UnauthorizedReadListener): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

/**
 * Stores a 401, 403, or 404 as the query value. TanStack Query keeps the last successful
 * `data` across later errors, so a thrown refusal would let a cached success return after
 * the next 500. A stored refusal replaces that success until the same key reads again.
 */
export async function readKeepingRefusal<T>(
  read: () => Promise<T>,
  statusOf: (error: Error) => number | undefined,
): Promise<StoredRead<T>> {
  const startedInEpoch = readIdentityEpoch()?.epoch ?? null;
  try {
    return { outcome: "value", value: await read() };
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    const status = authoritativeStatus(statusOf(error) ?? 0);
    if (status === 401) for (const listener of unauthorizedListeners) listener(startedInEpoch);
    if (status !== undefined) return { outcome: "refused", status };
    throw error;
  }
}

/** 401 and 403 are both "this actor may not read this"; 404 is a missing resource. */
export function refusalLabel(status: AuthoritativeStatus): "forbidden" | "not_found" {
  switch (status) {
    case 404:
      return "not_found";
    case 401:
    case 403:
      return "forbidden";
    default: {
      const unexpected: never = status;
      return unexpected;
    }
  }
}

/**
 * `staleTime` for a query whose data is a `StoredRead`: a stored refusal is stale at once, so
 * the next screen that mounts the shared entry asks again instead of reusing a 403 that a
 * newly granted permission has already lifted. Successful reads keep the usual window.
 */
export function storedReadStaleTime(query: {
  readonly state: { readonly data?: StoredRead<unknown> | undefined };
}): number {
  return query.state.data?.outcome === "refused" ? 0 : DEFAULT_QUERY_STALE_TIME_MS;
}
