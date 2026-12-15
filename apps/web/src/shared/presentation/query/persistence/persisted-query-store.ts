import { z } from "zod";

/** One stored answer, namespaced by actor and by the identity epoch it was read under. */
export const persistedQueryRecordSchema = z.object({
  /** `actorId` and the query hash: one record per actor and query. */
  id: z.string().min(1),
  actorId: z.string().min(1),
  epoch: z.string().min(1),
  format: z.number().int(),
  /** `policy@version` that projected it. */
  policy: z.string(),
  queryKey: z.array(z.unknown()).readonly(),
  /** Checked again by the owning policy before it is restored. */
  data: z.unknown(),
  dataUpdatedAt: z.number(),
  expiresAt: z.number(),
});

export type PersistedQueryRecord = z.infer<typeof persistedQueryRecordSchema>;

const recordId = z.object({ id: z.string() });

/** Where persisted answers live. Writes give way to a purge that started before them. */
export type PersistedQueryStore = {
  readonly readAll: () => Promise<readonly PersistedQueryRecord[]>;
  /**
   * Stores `record` unless `stillCurrent()` is false at the moment the write would start.
   * Writes and clears run in the order they start, so a clear started later always wins.
   */
  readonly put: (record: PersistedQueryRecord, stillCurrent: () => boolean) => Promise<void>;
  readonly remove: (ids: readonly string[]) => Promise<void>;
  readonly clear: () => Promise<void>;
};

const DATABASE = "futrob-query-cache";
const STORE = "queries";
const DATABASE_VERSION = 1;

function settled(request: IDBRequest | IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    if ("oncomplete" in request) {
      request.oncomplete = () => resolve();
      request.onabort = () => reject(request.error ?? new Error("IndexedDB transaction aborted"));
    } else {
      request.onsuccess = () => resolve();
    }
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

/**
 * IndexedDB store shared by every tab of this browser profile. Without IndexedDB (private
 * windows, blocked storage) every read is empty and every write is dropped: persistence only
 * ever saves a round trip, it never holds state the app needs.
 */
export function openIndexedDbQueryStore(factory: IDBFactory | undefined): PersistedQueryStore {
  let database: Promise<IDBDatabase | null> | null = null;

  function open(): Promise<IDBDatabase | null> {
    database ??= new Promise((resolve) => {
      if (!factory) {
        resolve(null);
        return;
      }
      try {
        const request = factory.open(DATABASE, DATABASE_VERSION);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains(STORE)) {
            request.result.createObjectStore(STORE, { keyPath: "id" });
          }
        };
        request.onsuccess = () => {
          const opened = request.result;
          // Another tab upgrading the schema closes this one; the next call reopens it.
          opened.onversionchange = () => {
            opened.close();
            database = null;
          };
          resolve(opened);
        };
        request.onerror = () => resolve(null);
        request.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return database;
  }

  async function write(run: (store: IDBObjectStore) => void, stillCurrent = () => true) {
    const opened = await open();
    // Checked in the same task that starts the transaction: no purge can slip in between.
    if (!opened || !stillCurrent()) return;
    try {
      const transaction = opened.transaction(STORE, "readwrite");
      run(transaction.objectStore(STORE));
      await settled(transaction);
    } catch {
      // Quota or a closing database: the answer simply isn't saved.
    }
  }

  function remove(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return Promise.resolve();
    return write((store) => {
      for (const id of ids) store.delete(id);
    });
  }

  return {
    readAll: async () => {
      const opened = await open();
      if (!opened) return [];
      let stored: readonly PersistedQueryRecord[] = [];
      const unreadable: string[] = [];
      try {
        const request = opened.transaction(STORE, "readonly").objectStore(STORE).getAll();
        await settled(request);
        // Whatever IndexedDB holds is parsed here, at the boundary, before anyone reads it.
        stored = request.result.flatMap((row) => {
          const parsed = persistedQueryRecordSchema.safeParse(row);
          if (parsed.success) return [parsed.data];
          // Written by another version of the app, or tampered with: never restored.
          const id = recordId.safeParse(row);
          if (id.success) unreadable.push(id.data.id);
          return [];
        });
      } catch {
        return [];
      }
      if (unreadable.length > 0) void remove(unreadable);
      return stored;
    },
    put: (record, stillCurrent) => write((store) => store.put(record), stillCurrent),
    remove,
    clear: () => write((store) => store.clear()),
  };
}
