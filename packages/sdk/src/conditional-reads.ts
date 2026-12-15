/**
 * Validators of earlier JSON reads, so a `GET` can be revalidated with `If-None-Match` and a
 * `304` answered from the stored body (#407). The product API sends `ETag` on public portal and
 * statistics reads and only answers `304` after the same publication gate or authorization
 * decision as the `200`, so a stored body is never shown to a caller the API would refuse.
 */
export interface ConditionalReadEntry {
  readonly etag: string;
  /** Serialized JSON exactly as received. */
  readonly body: string;
}

export interface ConditionalReadStore {
  get(key: string): ConditionalReadEntry | undefined;
  set(key: string, entry: ConditionalReadEntry): void;
  delete(key: string): void;
}

export interface ConditionalReadsOptions {
  readonly store: ConditionalReadStore;
  /**
   * Who the reads are made for: entries of one partition never answer another, so a server that
   * shares a store across requests must return the actor (or `anonymous`) here, never a token.
   */
  readonly partition: () => string | Promise<string>;
}

/**
 * Bounded in-memory store, least recently used first out. Sized for a Worker isolate or a mobile
 * session: entries beyond `maxEntries` or `maxBytes` (UTF-16 length of the bodies) are dropped,
 * and a body larger than a quarter of `maxBytes` is never kept.
 */
export function createMemoryConditionalReadStore(
  options: { readonly maxEntries?: number; readonly maxBytes?: number } = {},
): ConditionalReadStore {
  const maxEntries = options.maxEntries ?? 200;
  const maxBytes = options.maxBytes ?? 4 * 1024 * 1024;
  const entries = new Map<string, ConditionalReadEntry>();
  let bytes = 0;

  const remove = (key: string) => {
    const entry = entries.get(key);
    if (!entry) return;
    bytes -= entry.body.length;
    entries.delete(key);
  };

  return {
    get(key) {
      const entry = entries.get(key);
      if (!entry) return undefined;
      entries.delete(key);
      entries.set(key, entry);
      return entry;
    },
    set(key, entry) {
      remove(key);
      if (entry.body.length > maxBytes / 4) return;
      entries.set(key, entry);
      bytes += entry.body.length;
      for (const oldest of entries.keys()) {
        if (entries.size <= maxEntries && bytes <= maxBytes) break;
        remove(oldest);
      }
    },
    delete: remove,
  };
}
