import { ExecuteAccountDeletionUseCase } from "@futrob/identity";
import { asActorId, type ActorId } from "@futrob/shared-kernel";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { PostgresTransactionPort } from "@/adapters/persistence/pg-transaction.ts";
import {
  createIsolatedSchema,
  migrateIsolatedSchema,
  type IsolatedSchema,
} from "@/testing/isolated-schema.ts";
import { seedActors } from "@/testing/seed-actors.ts";
import { PostgresAccountDeletionRepository } from "./account-deletion.repositories.ts";

const databaseUrl = process.env.TEST_DATABASE_URL;
const REQUESTED = new Date("2026-11-10T09:00:00.000Z");
const DUE = new Date("2026-12-10T09:00:00.000Z");

describe.skipIf(!databaseUrl)("account deletion progress on Postgres", () => {
  let isolated: IsolatedSchema;
  let accounts: PostgresAccountDeletionRepository;

  beforeAll(async () => {
    isolated = await createIsolatedSchema(databaseUrl!, "account_deletion");
    await migrateIsolatedSchema(isolated.pool);
    accounts = new PostgresAccountDeletionRepository(isolated.pool);
  });
  afterAll(async () => {
    await isolated?.drop();
  });

  async function scheduled(id: string, revoked = true): Promise<ActorId> {
    const actorId = asActorId(id);
    await seedActors(isolated.pool, id);
    await accounts.schedule({ actorId, requestedAt: REQUESTED, scheduledFor: DUE });
    if (revoked) await accounts.markSessionsRevoked({ actorId, revokedAt: REQUESTED });
    return actorId;
  }

  function job(onErase: (actorId: ActorId) => Promise<void> = async () => undefined) {
    const erased: ActorId[] = [];
    const run = new ExecuteAccountDeletionUseCase({
      accounts,
      blockers: { listBlockers: async () => [] },
      events: { publish: async () => undefined, publishMany: async () => undefined },
      transaction: new PostgresTransactionPort(isolated.pool),
      clock: { now: () => DUE },
      sessions: { revokeAll: async () => undefined },
      identityEraser: {
        eraseIdentity: async (actorId) => {
          await onErase(actorId);
          erased.push(actorId);
        },
      },
    });
    return { run, erased };
  }

  it("makes a cancel wait on the claim and lose once erasure started", async () => {
    const actorId = await scheduled("actor-race");
    const transaction = new PostgresTransactionPort(isolated.pool);
    const locked = deferred();
    const release = deferred();

    const claim = transaction.runInTransaction(async () => {
      expect(await accounts.lockForErasure({ actorId, now: DUE })).toBe("pending");
      locked.resolve();
      await release.promise;
      await accounts.markErasureStarted({ actorId, startedAt: DUE });
    });
    await locked.promise;
    // Started outside the claim's async context, so it runs on its own connection.
    const cancelled = accounts.cancel(actorId);
    await waitForLockWaiter();
    release.resolve();
    await claim;
    await expect(cancelled).resolves.toBe("erasing");

    expect((await accounts.findState(actorId)).kind).toBe("scheduled");
    expect(await accounts.lockForErasure({ actorId, now: DUE })).toBe("erasing");
  });

  function deferred(): { promise: Promise<void>; resolve: () => void } {
    let resolve = () => {};
    const promise = new Promise<void>((done) => {
      resolve = done;
    });
    return { promise, resolve };
  }

  /** Resolves once another backend is blocked on a row lock in this database. */
  async function waitForLockWaiter(): Promise<void> {
    for (;;) {
      const waiting = await isolated.pool.query<{ count: string }>(
        `SELECT count(*) FROM pg_stat_activity
         WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      );
      if (Number(waiting.rows[0]?.count) > 0) return;
    }
  }

  it("finishes a deletion whose cancel arrived while auth erased the credentials", async () => {
    const actorId = await scheduled("actor-late-cancel");
    const { run, erased } = job(async (id) => {
      expect(await accounts.cancel(id)).toBe("erasing");
    });

    await run.execute();

    expect(erased).toContain(actorId);
    expect((await accounts.findState(actorId)).kind).toBe("deleted");
  });

  it("keeps a cancelled account active and never erases it", async () => {
    const actorId = await scheduled("actor-cancelled");
    expect(await accounts.cancel(actorId)).toBe("cancelled");
    expect(await accounts.cancel(actorId)).toBe("not-scheduled");
    const { run, erased } = job();

    await expect(run.execute()).resolves.toEqual({
      deleted: 0,
      postponed: 0,
      revocationsFailed: 0,
    });
    expect(erased).not.toContain(actorId);
    expect((await accounts.findState(actorId)).kind).toBe("active");
  });

  it("holds an unconfirmed revocation out of deletion until the job revokes it", async () => {
    const actorId = await scheduled("actor-unrevoked", false);

    expect(await accounts.listPendingSessionRevocations({ limit: 10 })).toEqual([actorId]);
    expect(await accounts.lockForErasure({ actorId, now: DUE })).toBe("not-due");

    await job().run.execute();
    expect(await accounts.listPendingSessionRevocations({ limit: 10 })).toEqual([]);
    expect((await accounts.findState(actorId)).kind).toBe("deleted");
  });
});
