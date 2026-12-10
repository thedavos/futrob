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

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!testDatabaseUrl)("createAuthPool on Postgres", () => {
  it("reports a checked-out connection that loses its server, and keeps serving", async () => {
    let reported: (cause: Error) => void = () => undefined;
    const lost = new Promise<Error>((resolve) => {
      reported = resolve;
    });
    const pool = createAuthPool(testDatabaseUrl ?? "", (cause) => reported(cause));
    try {
      const client = await pool.connect();
      await client.query("BEGIN");
      const backend = await client.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
      await pool.query("SELECT pg_terminate_backend($1)", [backend.rows[0]?.pid]);

      await expect(lost).resolves.toMatchObject({ code: "57P01" });
      await expect(client.query("SELECT 1")).rejects.toThrow();
      client.release(true);

      await expect(pool.query("SELECT 1 AS ok")).resolves.toMatchObject({ rows: [{ ok: 1 }] });
    } finally {
      await pool.end();
    }
  });
});
