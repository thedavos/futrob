import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { PostgresTransactionPort } from "@/adapters/persistence/pg-transaction.ts";
import { deferred } from "@/testing/deferred.ts";
import { createIsolatedSchema, type IsolatedSchema } from "@/testing/isolated-schema.ts";
import { PostgresPlayerPersonalStatsRepository } from "./player-postgres.repositories.ts";

const databaseUrl = process.env.TEST_DATABASE_URL;

/** Two competitions approving at once must not overwrite a shared player's personal row. */
describe.skipIf(!databaseUrl)("holding players on Postgres", () => {
  let isolated: IsolatedSchema;

  beforeAll(async () => {
    isolated = await createIsolatedSchema(databaseUrl ?? "", "player_stats_lock");
  });

  afterAll(async () => {
    await isolated?.drop();
  });

  it("makes a second transaction wait for the players it shares, and only for those", async () => {
    const transaction = new PostgresTransactionPort(isolated.pool);
    const stats = new PostgresPlayerPersonalStatsRepository(isolated.pool);
    const events: string[] = [];
    const held = deferred();
    const release = deferred();
    const first = transaction.runInTransaction(async () => {
      await stats.lockPlayers(["player-b", "player-a"]);
      held.resolve();
      await release.promise;
      events.push("first commits");
    });
    await Promise.race([held.promise, first]);

    await transaction.runInTransaction(() => stats.lockPlayers(["player-c"]));
    events.push("another player goes through");

    const second = transaction
      .runInTransaction(() => stats.lockPlayers(["player-a", "player-b"]))
      .then(() => events.push("second goes on"));
    await vi.waitFor(async () => {
      const waiting = await isolated.pool.query(
        `SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND NOT granted
           AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`,
      );
      expect(waiting.rows.length).toBeGreaterThan(0);
    });
    release.resolve();
    await Promise.all([first, second]);

    expect(events).toEqual(["another player goes through", "first commits", "second goes on"]);
  });

  it("refuses to hold players outside a transaction, where the lock would end at once", async () => {
    const stats = new PostgresPlayerPersonalStatsRepository(isolated.pool);
    await expect(stats.lockPlayers(["player-a"])).rejects.toThrow("transaction");
  });
});
