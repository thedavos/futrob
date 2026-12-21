import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import type { Pool } from "pg";
import {
  createRebuildTransactionPort,
  createTransactionPort,
  getPgExecutor,
} from "@/adapters/persistence/pg-transaction.ts";
import { createPostgresPool } from "@/adapters/persistence/postgres.ts";
import { instrumentPool, type SlowQuery } from "./instrument-pool.ts";
import { PerformanceRegistry } from "./performance-registry.ts";
import { currentRequestPerformance, runWithRequestPerformance } from "./request-performance.ts";

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)("instrumented product pool on Postgres", () => {
  const registry = new PerformanceRegistry({ now: () => new Date() });
  const slow: SlowQuery[] = [];
  let pool: Pool;
  /** The instrumentation's clock: only the test moves it. */
  let elapsedMs = 0;

  beforeAll(() => {
    const created = createPostgresPool(databaseUrl, () => undefined, {
      max: 1,
      statementTimeoutMillis: 1_000,
    });
    if (!created) throw new Error("TEST_DATABASE_URL is required");
    pool = created;
    instrumentPool(pool, {
      name: "product",
      registry,
      onSlowQuery: (query) => slow.push(query),
      monotonicNow: () => elapsedMs,
    });
  });

  afterAll(async () => {
    await pool?.end();
  });

  it("counts the round trips of a request and names its slow statement", async () => {
    const spent = await runWithRequestPerformance("/api/v1/slow", async () => {
      await createTransactionPort(pool).runInTransaction(async () => {
        const statement = getPgExecutor(pool).query("SELECT $1::text FROM pg_database LIMIT 1", [
          "ana@club.mx",
        ]);
        // Sent, and its answer cannot arrive before this function yields.
        elapsedMs += 150;
        await statement;
      });
      return currentRequestPerformance();
    });

    expect(spent?.queries).toBe(3);
    expect(spent?.dbMs).toBe(150);
    expect(slow).toEqual([
      expect.objectContaining({
        operation: "select pg_database",
        durationMs: 150,
        route: "/api/v1/slow",
        failed: false,
      }),
    ]);
    expect(registry.snapshot().pools[0]).toMatchObject({ totalCount: 1, idleCount: 1 });
  });

  it("gives a rebuild its own statement budget and returns the connection with the pool's", async () => {
    const budget = async () => {
      const result = await getPgExecutor(pool).query("SHOW statement_timeout");
      return result.rows;
    };
    const during = await createRebuildTransactionPort(pool, 45_000).runInTransaction(budget);

    expect(during).toEqual([{ statement_timeout: "45s" }]);
    expect(await budget()).toEqual([{ statement_timeout: "1s" }]);
  });
});
