import { AsyncLocalStorage } from "node:async_hooks";
import type { TransactionPort } from "@futrob/shared-kernel";
import type { Pool, PoolClient } from "pg";
import { logCorrelatedError, logCorrelatedInfo } from "@/context/request-correlation.ts";

const pgTxStorage = new AsyncLocalStorage<PoolClient>();

/** Pool or the request-scoped client when inside `runInTransaction`. */
export type PgExecutor = Pick<Pool, "query">;

export function getPgExecutor(pool: Pool): PgExecutor {
  return pgTxStorage.getStore() ?? pool;
}

export function isInPgTransaction(): boolean {
  return pgTxStorage.getStore() !== undefined;
}

let savepointCounter = 0;

/**
 * Runs `operation` all-or-nothing: inside an outer transaction as a SAVEPOINT, otherwise
 * in a transaction of its own. The scope is rolled back when the operation throws or when
 * `rollbackWhen` accepts its result, so a rejected outcome leaves no trace even though
 * the outer transaction may still commit.
 */
export async function runInPgAtomicScope<T>(
  pool: Pool,
  operation: () => Promise<T>,
  options: { readonly rollbackWhen?: (result: T) => boolean } = {},
): Promise<T> {
  const existing = pgTxStorage.getStore();
  if (existing) {
    const savepoint = `futrob_scope_${++savepointCounter}`;
    await existing.query(`SAVEPOINT ${savepoint}`);
    let result: T;
    try {
      result = await operation();
    } catch (error) {
      await existing.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
      await existing.query(`RELEASE SAVEPOINT ${savepoint}`);
      throw error;
    }
    if (options.rollbackWhen?.(result)) {
      await existing.query(`ROLLBACK TO SAVEPOINT ${savepoint}`);
    }
    await existing.query(`RELEASE SAVEPOINT ${savepoint}`);
    return result;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await pgTxStorage.run(client, operation);
    await client.query(options.rollbackWhen?.(result) ? "ROLLBACK" : "COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Prefer the original failure over a secondary rollback error.
    }
    throw error;
  } finally {
    client.release();
  }
}

/** Joins the caller's transaction as is, or opens one for a multi-statement write. */
export function joinOrRunInPgTransaction<T>(pool: Pool, operation: () => Promise<T>): Promise<T> {
  return isInPgTransaction() ? operation() : runInPgAtomicScope(pool, operation);
}

/** Keeps multi-query aggregate reads on one database snapshot. Mutation callers reuse their locked transaction. */
export async function runInPgReadSnapshot<T>(pool: Pool, operation: () => Promise<T>): Promise<T> {
  if (pgTxStorage.getStore()) return operation();
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const result = await pgTxStorage.run(client, operation);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Preserve the original read failure.
    }
    throw error;
  } finally {
    client.release();
  }
}

export class PostgresTransactionPort implements TransactionPort {
  constructor(private readonly pool: Pool) {}

  async runInTransaction<T>(operation: () => Promise<T>): Promise<T> {
    const existing = pgTxStorage.getStore();
    if (existing) {
      return operation();
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await pgTxStorage.run(client, operation);
      await client.query("COMMIT");
      logCorrelatedInfo("db.transaction.committed");
      return result;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Prefer the original failure over a secondary rollback error.
      }
      logCorrelatedError("db.transaction.rolled_back", {
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
      throw error;
    } finally {
      client.release();
    }
  }
}

/** Per statement, in the transaction of a full rebuild; interactive statements keep the pool's. */
export const REBUILD_STATEMENT_TIMEOUT_MS = 60_000;

/**
 * Transactions of heavy rebuilds (whole tables of a competition, brackets of a backfill). Raises
 * `statement_timeout` with `SET LOCAL`, so it ends with the transaction and the connection goes
 * back to the pool with the interactive budget. It covers the wait for the competition lock too,
 * which Postgres counts as statement time. Use it for the outermost transaction only: joining
 * one would raise the budget of the caller's remaining statements.
 */
export function createRebuildTransactionPort(
  pool: Pool | undefined,
  statementTimeoutMs: number = REBUILD_STATEMENT_TIMEOUT_MS,
): TransactionPort {
  const transaction = createTransactionPort(pool);
  if (!pool) return transaction;
  return {
    runInTransaction: (operation) =>
      transaction.runInTransaction(async () => {
        await getPgExecutor(pool).query(
          `SET LOCAL statement_timeout = ${Math.trunc(statementTimeoutMs)}`,
        );
        return operation();
      }),
  };
}

export class NoopTransactionPort implements TransactionPort {
  async runInTransaction<T>(operation: () => Promise<T>): Promise<T> {
    return operation();
  }
}

export function createTransactionPort(pool: Pool | undefined): TransactionPort {
  return pool ? new PostgresTransactionPort(pool) : new NoopTransactionPort();
}
