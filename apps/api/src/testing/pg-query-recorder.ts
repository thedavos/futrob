import { Client, type QueryResult } from "pg";
import { z } from "zod";

/**
 * One statement a pooled client sent, with when it started and when Postgres answered. A
 * `pool.query` hands the client a callback, so there is no answer to await: it ends as it starts.
 */
export interface RecordedQuery {
  readonly client: Client;
  readonly text: string;
  readonly startedAt: number;
  readonly endedAt: number;
}

/** `query(text, …)` or `query({ text, … })`; anything else (a cursor, a stream) has no text. */
const queryTextSchema = z.union([
  z.string(),
  z.object({ text: z.string() }).transform((config) => config.text),
]);

/** A pooled client answers with a promise; `pool.query` passes a callback and gets nothing back. */
interface QueryMethod {
  call(client: Client, ...args: readonly unknown[]): Promise<QueryResult> | undefined;
}

/**
 * Records every statement the pg clients send while `operation` runs, without changing
 * them. Patches the shared `Client` prototype, so run one recorder at a time.
 */
export async function recordQueries<T>(
  operation: () => Promise<T>,
): Promise<{ readonly value: T; readonly queries: readonly RecordedQuery[] }> {
  const queries: RecordedQuery[] = [];
  const descriptor = Object.getOwnPropertyDescriptor(Client.prototype, "query");
  if (!descriptor) throw new Error("pg Client.prototype has no query method to record");
  const original: QueryMethod = descriptor.value;
  function recorder(this: Client, ...args: readonly unknown[]) {
    const decoded = queryTextSchema.safeParse(args[0]);
    const text = decoded.success ? decoded.data : "";
    const startedAt = performance.now();
    const settle = () =>
      queries.push({ client: this, text, startedAt, endedAt: performance.now() });
    const pending = original.call(this, ...args);
    if (pending) pending.then(settle, settle);
    else settle();
    return pending;
  }
  Object.defineProperty(Client.prototype, "query", { ...descriptor, value: recorder });
  try {
    const value = await operation();
    return { value, queries };
  } finally {
    Object.defineProperty(Client.prototype, "query", descriptor);
  }
}

/** Statements, time holding the competition lock and time waiting for it, per command. */
export interface LockedCommandMeasure {
  readonly queries: number;
  readonly lockWaitMs: number;
  readonly lockHeldMs: number;
}

/** Splits the recording into the commands that took the competition lock, in start order. */
export function measureLockedCommands(
  queries: readonly RecordedQuery[],
): readonly LockedCommandMeasure[] {
  const byClient = new Map<Client, RecordedQuery[]>();
  for (const query of [...queries].sort((left, right) => left.startedAt - right.startedAt)) {
    const list = byClient.get(query.client) ?? [];
    list.push(query);
    byClient.set(query.client, list);
  }
  const measures: { startedAt: number; measure: LockedCommandMeasure }[] = [];
  for (const list of byClient.values()) {
    let begin = 0;
    list.forEach((query, index) => {
      const text = query.text.trim().toUpperCase();
      if (text === "BEGIN") begin = index;
      if (text !== "COMMIT" && text !== "ROLLBACK") return;
      const transaction = list.slice(begin, index + 1);
      const lock = transaction.find((statement) =>
        statement.text.includes("pg_advisory_xact_lock(hashtextextended"),
      );
      const [first] = transaction;
      if (!lock || !first) return;
      measures.push({
        startedAt: first.startedAt,
        measure: {
          queries: transaction.length,
          lockWaitMs: lock.endedAt - lock.startedAt,
          lockHeldMs: query.endedAt - lock.endedAt,
        },
      });
    });
  }
  return measures
    .sort((left, right) => left.startedAt - right.startedAt)
    .map(({ measure }) => measure);
}
