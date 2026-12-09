import { describe, expect, it } from "vite-plus/test";
import {
  AUTH_DB_IDLE_IN_TRANSACTION_TIMEOUT_MS,
  AUTH_DB_STATEMENT_TIMEOUT_MS,
  createAuthPool,
} from "./database.ts";

// pg opens no connection until a query, so this pool never reaches a server.
const DATABASE_URL = "postgres://futrob:unused@127.0.0.1:1/futrob";

describe("createAuthPool", () => {
  it("keeps idle sockets alive and ends a transaction left idle, releasing its advisory lock", async () => {
    const pool = createAuthPool(DATABASE_URL, () => undefined);

    expect(pool.options).toMatchObject({
      keepAlive: true,
      statement_timeout: AUTH_DB_STATEMENT_TIMEOUT_MS,
      idle_in_transaction_session_timeout: AUTH_DB_IDLE_IN_TRANSACTION_TIMEOUT_MS,
    });
    await pool.end();
  });
});
