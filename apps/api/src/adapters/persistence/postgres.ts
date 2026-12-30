import pg from "pg";
import type { Pool } from "pg";

export type DbHealthStatus = "ok" | "error" | "skipped";

export interface PostgresHealth {
  check(): Promise<DbHealthStatus>;
  close(): Promise<void>;
}

/**
 * Receives errors of pooled connections that arrive outside a query: a database restart,
 * failover or network reset, or Postgres ending a transaction left idle. pg emits them as
 * an `error` event; without a listener Node crashes the process.
 */
export type ConnectionErrorHandler = (error: Error) => void;

/**
 * pg-pool listens for a connection's errors only while it sits idle in the pool. A
 * checked-out connection emits on itself, for example when Postgres ends its transaction
 * after `idle_in_transaction_session_timeout`; its next query then fails and its holder
 * releases it with the error, which removes it from the pool.
 */
function reportConnectionErrors(pool: Pool, onError: ConnectionErrorHandler): void {
  pool.on("error", onError);
  pool.on("acquire", (client) => client.on("error", onError));
  pool.on("release", (_error, client) => client.removeListener("error", onError));
}

export type ProductPoolLimits = Readonly<{
  /** Maximum pooled connections for product queries and transactions. */
  max: number;
  /** Longest a query waits for a pooled or newly opened connection before failing. */
  connectionTimeoutMillis: number;
  /**
   * Server-side timeout for a single SQL statement, lock waits included. Heavy rebuilds raise
   * it for their own transaction (`createRebuildTransactionPort`).
   */
  statementTimeoutMillis: number;
  /** How long an idle connection stays open before closing. */
  idleTimeoutMillis: number;
  /**
   * Server side: longest a session may sit idle inside an open transaction before Postgres
   * ends it, releasing its row and advisory locks. It bounds one gap between statements,
   * not the whole transaction.
   */
  idleInTransactionTimeoutMillis: number;
}>;

/**
 * Interactive statement budget (#409): on a seeded 190-Encounter league no statement passed
 * 100 ms and an approval held the competition lock about 0.1 s, so 10 s leaves room for a
 * queue of approvals or a rebuild ahead in the same lock. `DB_STATEMENT_TIMEOUT_MS` changes it.
 *
 * The idle-in-transaction bound is over twice the statement timeout: a transaction may wait
 * for another pooled query (connection wait plus statement) between its own statements,
 * but provider HTTP calls run outside transactions.
 */
export const DEFAULT_PRODUCT_POOL_LIMITS = {
  max: 15,
  connectionTimeoutMillis: 3_000,
  statementTimeoutMillis: 10_000,
  idleTimeoutMillis: 60_000,
  idleInTransactionTimeoutMillis: 30_000,
} as const satisfies ProductPoolLimits;

/**
 * Shared Postgres pool factory with defensive timeouts. Without `DATABASE_URL`
 * returns undefined so modules can fall back to in-memory adapters for local/dev.
 */
export function createPostgresPool(
  databaseUrl: string | undefined,
  onConnectionError: ConnectionErrorHandler,
  limits: Partial<ProductPoolLimits> = {},
): Pool | undefined {
  if (!databaseUrl) {
    return undefined;
  }
  const resolved = { ...DEFAULT_PRODUCT_POOL_LIMITS, ...limits };
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: resolved.max,
    connectionTimeoutMillis: resolved.connectionTimeoutMillis,
    statement_timeout: resolved.statementTimeoutMillis,
    idle_in_transaction_session_timeout: resolved.idleInTransactionTimeoutMillis,
    idleTimeoutMillis: resolved.idleTimeoutMillis,
    keepAlive: true,
  });
  reportConnectionErrors(pool, onConnectionError);
  return pool;
}

export type RateLimitPoolLimits = Readonly<{
  /** Connections reserved for BFF rate-limit checks. */
  max: number;
  /** Longest a check waits for a pooled or newly opened connection before it fails (503). */
  connectionTimeoutMillis: number;
  /** Server side: longest one statement of a check may run. */
  statementTimeoutMillis: number;
  /** How long an unused connection stays open, so a quiet spell does not force a reconnect. */
  idleTimeoutMillis: number;
}>;

/**
 * The client-side bound of a whole check, network stalls included, is the limiter's
 * `RATE_LIMIT_CHECK_BUDGET_MS`; these limits only bound its parts. The row-lock wait is set
 * by the check's own statement (`RATE_LIMIT_LOCK_TIMEOUT_MS`), because Neon's proxy drops
 * startup parameters such as `statement_timeout`. Not measured against Railway or Neon.
 */
export const RATE_LIMIT_POOL_LIMITS = {
  max: 5,
  connectionTimeoutMillis: 1_000,
  statementTimeoutMillis: 1_000,
  idleTimeoutMillis: 60_000,
} as const satisfies RateLimitPoolLimits;

/**
 * Small pool for BFF rate-limit checks only (ADR-0034). A burst of checks waiting on one
 * counter row fills these connections and then fails fast, without taking the product
 * pool that every other route uses.
 */
export function createRateLimitPostgresPool(
  input: Readonly<{
    databaseUrl: string | undefined;
    onConnectionError: ConnectionErrorHandler;
    limits?: RateLimitPoolLimits;
    /** Postgres startup options, such as `-c search_path=...` in tests. */
    options?: string;
  }>,
): Pool | undefined {
  if (!input.databaseUrl) {
    return undefined;
  }
  const limits = input.limits ?? RATE_LIMIT_POOL_LIMITS;
  const pool = new pg.Pool({
    connectionString: input.databaseUrl,
    max: limits.max,
    connectionTimeoutMillis: limits.connectionTimeoutMillis,
    statement_timeout: limits.statementTimeoutMillis,
    idleTimeoutMillis: limits.idleTimeoutMillis,
    keepAlive: true,
    options: input.options,
  });
  reportConnectionErrors(pool, input.onConnectionError);
  return pool;
}

/** With the pool's connection wait, it must stay under the 15 s that uptime checks allow. */
const HEALTH_QUERY_TIMEOUT_MS = 5_000;

/**
 * Lazy Postgres health probe. Without a pool it reports `skipped` so the API
 * boots without a database.
 */
export function createPostgresHealth(
  pool: Pool | undefined,
  timeoutMs = HEALTH_QUERY_TIMEOUT_MS,
): PostgresHealth {
  if (!pool) {
    return {
      check: () => Promise.resolve("skipped"),
      close: () => Promise.resolve(),
    };
  }

  // `statement_timeout` runs on the server, so it cannot bound a connection that went silent.
  const probe = { text: "SELECT 1", query_timeout: timeoutMs };
  return {
    async check() {
      try {
        await pool.query(probe);
        return "ok";
      } catch {
        return "error";
      }
    },
    async close() {
      await pool.end();
    },
  };
}
