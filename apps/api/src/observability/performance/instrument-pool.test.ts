import { EventEmitter } from "node:events";
import { Client, Pool } from "pg";
import { describe, expect, it } from "vite-plus/test";
import { instrumentPool, type SlowQuery } from "./instrument-pool.ts";
import { PerformanceRegistry } from "./performance-registry.ts";
import {
  currentRequestPerformance,
  runWithRequestPerformance,
  type RequestPerformance,
} from "./request-performance.ts";

/** Milliseconds each statement takes on the test's own clock. */
const DURATIONS = new Map([
  ["SELECT id FROM teams WHERE name = $1", 5],
  ["SELECT id FROM official_results WHERE id = $1", 250],
  ["UPDATE teams SET name = $1", 150],
]);

/** The real pg-pool over a connection that answers on a manual clock, without a server. */
function setup(max: number) {
  let elapsed = 0;
  class FakeClient extends EventEmitter {
    readonly _queryable = true;
    connect(done: (error?: Error) => void) {
      setImmediate(done);
    }
    query(text: string, _values: unknown, done?: (error: Error | null, result?: object) => void) {
      const settle = () => {
        elapsed += DURATIONS.get(text) ?? 0;
        return text.startsWith("UPDATE") ? new Error("canceling statement") : null;
      };
      if (done) {
        setImmediate(() => {
          const error = settle();
          done(error, error ? undefined : { rows: [] });
        });
        return undefined;
      }
      return new Promise((resolve, reject) => {
        setImmediate(() => {
          const error = settle();
          if (error) reject(error);
          else resolve({ rows: [] });
        });
      });
    }
    end(done?: () => void) {
      done?.();
    }
  }
  // SAFETY: pg-pool only calls the methods the fake implements.
  const pool = new Pool({ max, Client: FakeClient as unknown as typeof Client });
  const registry = new PerformanceRegistry({ now: () => new Date(0) });
  const slow: SlowQuery[] = [];
  instrumentPool(pool, {
    name: "product",
    registry,
    onSlowQuery: (query) => slow.push(query),
    monotonicNow: () => elapsed,
  });
  return { pool, registry, slow };
}

function inRequest(route: string, run: () => Promise<unknown>): Promise<RequestPerformance> {
  return runWithRequestPerformance(route, async () => {
    await run();
    return currentRequestPerformance()!;
  });
}

describe("instrumentPool", () => {
  it("charges each request with its own statements and wait when they share a connection", async () => {
    const { pool, registry } = setup(1);

    const [first, second] = await Promise.all([
      inRequest("/first", () => pool.query("SELECT id FROM official_results WHERE id = $1", ["a"])),
      inRequest("/second", async () => {
        await pool.query("SELECT id FROM teams WHERE name = $1", ["b"]);
        const client = await pool.connect();
        await client.query("SELECT id FROM teams WHERE name = $1", ["c"]);
        client.release();
      }),
    ]);

    expect(first).toMatchObject({ route: "/first", queries: 1, dbMs: 250, poolWaitMs: 0 });
    // It queued behind the first request's 250 ms, then sent two statements of 5 ms.
    expect(second).toMatchObject({ route: "/second", queries: 2, dbMs: 10, poolWaitMs: 250 });
    expect(registry.snapshot().pools).toEqual([
      expect.objectContaining({
        name: "product",
        max: 1,
        totalCount: 1,
        idleCount: 1,
        waitingCount: 0,
        acquisitions: 3,
        failedAcquisitions: 0,
        waitMs: { p50: 0, p95: 250, max: 250 },
      }),
    ]);
    await pool.end();
  });

  it("reports slow statements by operation, without SQL or parameters", async () => {
    const { pool, registry, slow } = setup(2);

    await inRequest("/api/v1/teams/:teamId", async () => {
      await pool.query("SELECT id FROM teams WHERE name = $1", ["ana@club.mx"]);
      await pool.query("SELECT id FROM official_results WHERE id = $1", ["ana@club.mx"]);
    });
    await expect(pool.query("UPDATE teams SET name = $1", ["secret"])).rejects.toThrow("canceling");

    expect(slow).toEqual([
      {
        pool: "product",
        operation: "select official_results",
        durationMs: 250,
        failed: false,
        route: "/api/v1/teams/:teamId",
      },
      { pool: "product", operation: "update teams", durationMs: 150, failed: true, route: null },
    ]);
    const { slowQueries } = registry.snapshot();
    expect(slowQueries).toEqual([
      { pool: "product", operation: "select official_results", count: 1, maxMs: 250 },
      { pool: "product", operation: "update teams", count: 1, maxMs: 150 },
    ]);
    expect(JSON.stringify([slow, slowQueries])).not.toMatch(/ana@club|secret|\$1|WHERE/);
    await pool.end();
  });
});
