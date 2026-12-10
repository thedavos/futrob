import { describe, expect, it } from "vite-plus/test";
import {
  createPostgresPool,
  createRateLimitPostgresPool,
  DEFAULT_PRODUCT_POOL_LIMITS,
  RATE_LIMIT_POOL_LIMITS,
} from "./postgres.ts";

// pg opens no connection until a query, so these pools never reach a server.
const DATABASE_URL = "postgres://futrob:unused@127.0.0.1:1/futrob";

describe("Postgres pools", () => {
  it.each([
    [
      "product",
      (onConnectionError: (error: Error) => void) =>
        createPostgresPool(DATABASE_URL, onConnectionError),
    ],
    [
      "rate limit",
      (onConnectionError: (error: Error) => void) =>
        createRateLimitPostgresPool({ databaseUrl: DATABASE_URL, onConnectionError }),
    ],
  ])(
    "hands an idle connection error on the %s pool to the handler instead of crashing",
    async (_name, create) => {
      const received: Error[] = [];
      const pool = create((error) => received.push(error));
      const lost = new Error("terminating connection due to administrator command");

      pool?.emit("error", lost);

      expect(received).toEqual([lost]);
      await pool?.end();
    },
  );

  it("opens product connections that end a transaction left idle and keep dead peers detectable", async () => {
    const pool = createPostgresPool(DATABASE_URL, () => undefined);

    expect(pool?.options).toMatchObject({
      keepAlive: true,
      statement_timeout: DEFAULT_PRODUCT_POOL_LIMITS.statementTimeoutMillis,
      idle_in_transaction_session_timeout:
        DEFAULT_PRODUCT_POOL_LIMITS.idleInTransactionTimeoutMillis,
    });
    await pool?.end();
  });

  it("opens rate-limit connections that keep dead peers detectable", async () => {
    const pool = createRateLimitPostgresPool({
      databaseUrl: DATABASE_URL,
      onConnectionError: () => undefined,
    });

    expect(pool?.options).toMatchObject({
      keepAlive: true,
      statement_timeout: RATE_LIMIT_POOL_LIMITS.statementTimeoutMillis,
    });
    await pool?.end();
  });

  it("returns no pool without DATABASE_URL", () => {
    expect(createPostgresPool(undefined, () => undefined)).toBeUndefined();
    expect(
      createRateLimitPostgresPool({ databaseUrl: undefined, onConnectionError: () => undefined }),
    ).toBeUndefined();
  });
});

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!testDatabaseUrl)("Postgres pools on Postgres", () => {
  it("reports a checked-out transaction Postgres ends for idling, and keeps serving", async () => {
    let reported: (error: Error) => void = () => undefined;
    const ended = new Promise<Error>((resolve) => {
      reported = resolve;
    });
    const pool = createPostgresPool(testDatabaseUrl, (error) => reported(error), {
      idleInTransactionTimeoutMillis: 100,
    });
    if (!pool) throw new Error("TEST_DATABASE_URL is required");
    try {
      const client = await pool.connect();
      await client.query("BEGIN");

      await expect(ended).resolves.toMatchObject({ code: "25P03" });
      await expect(client.query("SELECT 1")).rejects.toThrow();
      client.release(true);

      await expect(pool.query("SELECT 1 AS ok")).resolves.toMatchObject({ rows: [{ ok: 1 }] });
    } finally {
      await pool.end();
    }
  });
});
