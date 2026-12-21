import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import type { Client, Pool, PoolClient } from "pg";
import { authSchema } from "./drizzle-schema.ts";

export type AuthDb = ReturnType<typeof createAuthDb>;

export function createAuthDb(client: Pool | Client | PoolClient) {
  return drizzle(client, { schema: authSchema });
}

export const DEFAULT_AUTH_DB_POOL_MAX = 10;
export const AUTH_DB_CONNECTION_TIMEOUT_MS = 2_000;
export const AUTH_DB_IDLE_TIMEOUT_MS = 60_000;
export const AUTH_DB_STATEMENT_TIMEOUT_MS = 5_000;
/**
 * Longest one gap between statements of an open transaction. Actor provisioning holds an
 * advisory lock in its transaction and makes no outside calls there, so twice the
 * statement timeout ends only a stuck session and releases its lock and connection.
 */
export const AUTH_DB_IDLE_IN_TRANSACTION_TIMEOUT_MS = 10_000;

/**
 * pg-pool uses plain errors without SQLSTATE for these two acquisition failures.
 * Drizzle wraps them in a query error. Never log its message (it includes parameters).
 */
export function authPoolTimeout(cause: unknown): "connect_timeout" | "pool_timeout" | null {
  const error = cause instanceof Error && cause.cause instanceof Error ? cause.cause : null;
  for (const failure of [cause, error]) {
    if (!(failure instanceof Error)) continue;
    if (failure.message === "Connection terminated due to connection timeout")
      return "connect_timeout";
    if (failure.message === "timeout exceeded when trying to connect") return "pool_timeout";
  }
  return null;
}

export interface AuthPoolOptions {
  readonly max?: number;
}

/**
 * One pool for the process with defensive timeouts so a slow Postgres query or
 * burst of `get-session` checks cannot hang the auth server indefinitely.
 * Drizzle checks a client out per query and per transaction, so the advisory
 * lock in actor provisioning stays on one connection.
 */
export function createAuthPool(
  connectionString: string,
  onConnectionError: (cause: Error) => void,
  options: AuthPoolOptions = {},
): Pool {
  const pool = new pg.Pool({
    connectionString,
    max: options.max ?? DEFAULT_AUTH_DB_POOL_MAX,
    connectionTimeoutMillis: AUTH_DB_CONNECTION_TIMEOUT_MS,
    idleTimeoutMillis: AUTH_DB_IDLE_TIMEOUT_MS,
    statement_timeout: AUTH_DB_STATEMENT_TIMEOUT_MS,
    idle_in_transaction_session_timeout: AUTH_DB_IDLE_IN_TRANSACTION_TIMEOUT_MS,
    // Detects dead peers (failover, NAT reset) on idle sockets, like the API pools.
    keepAlive: true,
  });
  reportConnectionErrors(pool, onConnectionError);
  return pool;
}

/**
 * A connection that loses its server outside a query (restart, failover, a transaction
 * Postgres ends for idling) emits `error`; without a listener Node exits. pg-pool listens
 * only while the connection sits idle, so a checked-out one gets the handler too. Its next
 * query then fails and its holder releases it with the error.
 */
function reportConnectionErrors(pool: Pool, onError: (cause: Error) => void): void {
  pool.on("error", onError);
  pool.on("acquire", (client) => client.on("error", onError));
  pool.on("release", (_error, client) => client.removeListener("error", onError));
}
