import { describe, expect, it } from "vite-plus/test";
import { createAuthPool } from "./database.ts";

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
