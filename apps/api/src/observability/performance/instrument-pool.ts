import { AsyncResource } from "node:async_hooks";
import type { Pool, PoolClient, QueryConfig, QueryResult } from "pg";
import { z } from "zod";
import {
  SLOW_QUERY_THRESHOLD_MS,
  type InstrumentedPoolName,
  type PerformanceRegistry,
} from "./performance-registry.ts";
import { queryOperationName } from "./query-operation.ts";
import { currentRequestPerformance } from "./request-performance.ts";

/** A slow statement as it may be logged: no SQL, no parameters. */
export interface SlowQuery {
  readonly pool: InstrumentedPoolName;
  readonly operation: string;
  readonly durationMs: number;
  readonly failed: boolean;
  /** Route template of the request that sent it; null for a background job. */
  readonly route: string | null;
}

export interface PoolInstrumentation {
  readonly name: InstrumentedPoolName;
  readonly registry: PerformanceRegistry;
  readonly onSlowQuery: (query: SlowQuery) => void;
  /** Monotonic milliseconds; only differences are used. */
  readonly monotonicNow?: () => number;
}

/** `query(text, …)` or `query({ text, … })`; anything else (a cursor, a stream) has no text. */
const queryTextSchema = z
  .union([z.string(), z.object({ text: z.string() }).transform((config) => config.text)])
  .catch("");

type PgCallback = (error: Error | null | undefined, ...rest: unknown[]) => void;
type PgArgument = string | QueryConfig | readonly unknown[] | PgCallback | undefined;
/** `connect` or `query`: answers through a trailing callback or, without one, a promise. */
type PgMethod = (...args: PgArgument[]) => Promise<PoolClient | QueryResult> | undefined;

/**
 * Measures every connection wait and statement of `pool`, on the pool itself and on the
 * connections it lends, and charges them to the request that asked. pg-pool answers a queued
 * `connect` from whichever request released the connection, so the callback is bound to the
 * asking request's async context.
 */
export function instrumentPool(pool: Pool, instrumentation: PoolInstrumentation): void {
  const { name, registry } = instrumentation;
  const now = instrumentation.monotonicNow ?? (() => performance.now());
  registry.registerPool(name, pool, pool.options.max);
  // Read before replacing it: `pool.query` calls `this.connect`, so it goes through here too.
  // SAFETY: PgMethod is the union of pg's overloads, and the arguments pass through unchanged.
  const connect = pool.connect.bind(pool) as PgMethod;

  const measuredConnect: PgMethod = (...args) => {
    const startedAt = now();
    const request = currentRequestPerformance();
    return observe(connect, args, (failed) => {
      const waitMs = now() - startedAt;
      if (request) request.poolWaitMs += waitMs;
      registry.recordAcquisition(name, waitMs, failed);
    });
  };
  Object.defineProperty(pool, "connect", { configurable: true, value: measuredConnect });
  pool.on("connect", (client) => instrumentClient(client, instrumentation, now));
}

function instrumentClient(
  client: PoolClient,
  { name, registry, onSlowQuery }: PoolInstrumentation,
  now: () => number,
): void {
  // SAFETY: PgMethod is the union of pg's overloads, and the arguments pass through unchanged.
  const query = client.query.bind(client) as PgMethod;

  const measuredQuery: PgMethod = (...args) => {
    const startedAt = now();
    const request = currentRequestPerformance();
    if (request) request.queries += 1;
    return observe(query, args, (failed) => {
      const durationMs = now() - startedAt;
      if (request) request.dbMs += durationMs;
      if (durationMs <= SLOW_QUERY_THRESHOLD_MS) return;
      const operation = queryOperationName(queryTextSchema.parse(args[0]));
      registry.recordSlowQuery(name, operation, durationMs);
      onSlowQuery({
        pool: name,
        operation,
        durationMs: Math.round(durationMs),
        failed,
        route: request?.route ?? null,
      });
    });
  };
  Object.defineProperty(client, "query", { configurable: true, value: measuredQuery });
}

/** Calls a pg method unchanged and reports once, when its callback or promise settles. */
function observe(
  method: PgMethod,
  args: readonly PgArgument[],
  settled: (failed: boolean) => void,
): ReturnType<PgMethod> {
  const callback = args.at(-1);
  if (callback instanceof Function) {
    const reported: PgCallback = (error, ...rest) => {
      settled(Boolean(error));
      callback(error, ...rest);
    };
    return method(...args.slice(0, -1), AsyncResource.bind(reported));
  }
  const result = method(...args);
  if (result instanceof Promise) {
    result.then(
      () => settled(false),
      () => settled(true),
    );
  }
  return result;
}
