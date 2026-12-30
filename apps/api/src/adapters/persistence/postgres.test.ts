import { createServer, type Socket } from "node:net";
import { describe, expect, it } from "vite-plus/test";
import {
  createPostgresHealth,
  createPostgresPool,
  createRateLimitPostgresPool,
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

  it("applies defensive default timeouts and keepAlive to product and rate-limit pools without overrides", async () => {
    const product = createPostgresPool(DATABASE_URL, () => undefined);
    const rateLimit = createRateLimitPostgresPool({
      databaseUrl: DATABASE_URL,
      onConnectionError: () => undefined,
    });
    try {
      expect(product?.options).toMatchObject({
        keepAlive: true,
        max: 15,
        connectionTimeoutMillis: 3_000,
        idleTimeoutMillis: 60_000,
        statement_timeout: 10_000,
        idle_in_transaction_session_timeout: 30_000,
      });
      expect(rateLimit?.options).toMatchObject({
        keepAlive: true,
        max: 5,
        connectionTimeoutMillis: 1_000,
        idleTimeoutMillis: 60_000,
        statement_timeout: 1_000,
      });
    } finally {
      await product?.end();
      await rateLimit?.end();
    }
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

describe("Postgres health probe", () => {
  it("reports an error when an open connection stops answering", async () => {
    const sockets: Socket[] = [];
    // Accepts the login, then keeps the socket open and never answers the query.
    const silent = createServer((socket) => {
      sockets.push(socket);
      socket.once("data", () => {
        const authenticationOk = Buffer.from([0x52, 0, 0, 0, 8, 0, 0, 0, 0]);
        const readyForQuery = Buffer.from([0x5a, 0, 0, 0, 5, 0x49]);
        socket.write(Buffer.concat([authenticationOk, readyForQuery]));
      });
    });
    await new Promise<void>((resolve) => silent.listen(0, "127.0.0.1", resolve));
    const address = silent.address();
    if (!address || typeof address === "string") throw new Error("Missing server address");
    const pool = createPostgresPool(
      `postgres://futrob:unused@127.0.0.1:${address.port}/futrob`,
      () => undefined,
    );
    const health = createPostgresHealth(pool, 50);
    try {
      await expect(health.check()).resolves.toBe("error");
      expect(sockets).toHaveLength(1);
    } finally {
      for (const socket of sockets) socket.destroy();
      await health.close();
      silent.close();
    }
  });
});
