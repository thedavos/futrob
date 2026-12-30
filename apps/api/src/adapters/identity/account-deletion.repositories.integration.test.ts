import {
  ConfirmPublicAccountDeletionUseCase,
  ExecuteAccountDeletionUseCase,
  InitiatePublicAccountDeletionUseCase,
} from "@futrob/identity";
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
import {
  CryptoPublicAccountDeletionTokenService,
  PostgresActorByEmailReader,
  PostgresPublicAccountDeletionTokenRepository,
} from "./public-account-deletion.adapters.ts";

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
      erasuresFailed: 0,
    });
    expect(erased).not.toContain(actorId);
    expect((await accounts.findState(actorId)).kind).toBe("active");
  });

  it("lists the oldest due accounts that the run has not visited yet", async () => {
    const [first, second] = [await scheduled("actor-due-a"), await scheduled("actor-due-b")];
    const listDue = (exclude: readonly ActorId[]) =>
      accounts.listDue({ now: DUE, limit: 1, exclude });

    expect(await listDue([])).toEqual([first]);
    expect(await listDue([first])).toEqual([second]);
    expect(await listDue([first, second])).toEqual([]);
  });

  it("holds an unconfirmed revocation out of deletion until the job revokes it", async () => {
    const actorId = await scheduled("actor-unrevoked", false);

    expect(await accounts.listPendingSessionRevocations({ limit: 10 })).toEqual([actorId]);
    expect(await accounts.lockForErasure({ actorId, now: DUE })).toBe("not-due");

    await job().run.execute();
    expect(await accounts.listPendingSessionRevocations({ limit: 10 })).toEqual([]);
    expect((await accounts.findState(actorId)).kind).toBe("deleted");
  });

  it("persists hashed single-use public deletion tokens, enforces expiry, and cleans them on anonymization", async () => {
    const actorId = asActorId("actor-public-pg");
    await seedActors(isolated.pool, actorId);
    await isolated.pool.query(
      `INSERT INTO actor_contact_profiles (actor_id, display_name, email, updated_at)
       VALUES ($1, 'Public PG', 'Public.PG@Futrob.Com', $2)`,
      [actorId, REQUESTED],
    );

    const tokens = new PostgresPublicAccountDeletionTokenRepository(isolated.pool);
    const tokenService = new CryptoPublicAccountDeletionTokenService();
    const actorsByEmail = new PostgresActorByEmailReader(isolated.pool);
    const sent: Array<{ to: string; confirmUrl: string }> = [];
    let failNextMail = false;
    const revokedSessions: ActorId[] = [];
    let now = REQUESTED;
    const clock = { now: () => now };
    let seq = 0;

    const initiate = new InitiatePublicAccountDeletionUseCase({
      actorsByEmail,
      accounts,
      tokens,
      tokenService,
      mail: {
        sendVerification: async (msg) => {
          if (failNextMail) {
            failNextMail = false;
            throw new Error("resend outage");
          }
          sent.push({ to: msg.to, confirmUrl: msg.confirmUrl });
        },
      },
      confirmUrl: (rawToken) => `https://futrob.com/account/delete?token=${rawToken}`,
      clock,
      ids: { generate: () => `tok-${++seq}` },
    });
    const confirm = new ConfirmPublicAccountDeletionUseCase({
      actorsByEmail,
      accounts,
      blockers: { listBlockers: async () => [] },
      sessions: {
        revokeAll: async (id) => {
          revokedSessions.push(id);
        },
      },
      tokens,
      tokenService,
      transaction: new PostgresTransactionPort(isolated.pool),
      clock,
    });

    await expect(initiate.execute({ email: "missing@futrob.com", locale: "es" })).resolves.toEqual({
      accepted: true,
    });
    await expect(
      initiate.execute({ email: "public.pg@futrob.com", locale: "es" }),
    ).resolves.toEqual({ accepted: true });
    expect(sent).toHaveLength(1);
    const rawToken = new URL(sent[0]!.confirmUrl).searchParams.get("token") ?? "";
    expect(rawToken).not.toBe("");

    // Stored token is hashed, never raw.
    const stored = await isolated.pool.query<{ token_hash: string }>(
      `SELECT token_hash FROM account_deletion_tokens WHERE actor_id = $1`,
      [actorId],
    );
    expect(stored.rows[0]?.token_hash).toBe(tokenService.hash(rawToken));
    expect(stored.rows[0]?.token_hash).not.toBe(rawToken);

    // Changing the actor's email invalidates tokens issued for the old address atomically in Postgres.
    await isolated.pool.query(
      `UPDATE actor_contact_profiles SET email = 'Changed.PG@Futrob.Com' WHERE actor_id = $1`,
      [actorId],
    );
    const afterEmailChange = await confirm.execute({ token: rawToken });
    expect(afterEmailChange.isErr() && afterEmailChange.error.code).toBe(
      "identity.account_deletion_token_invalid",
    );
    expect(await tokens.consumeByHash({ tokenHash: tokenService.hash(rawToken), now })).toBeNull();
    expect((await accounts.findState(actorId)).kind).toBe("active");
    expect(revokedSessions).toEqual([]);

    // Restore original email to verify expiry and re-initiation preservation.
    await isolated.pool.query(
      `UPDATE actor_contact_profiles SET email = 'Public.PG@Futrob.Com' WHERE actor_id = $1`,
      [actorId],
    );

    // Expired token is rejected.
    now = new Date(REQUESTED.getTime() + 61 * 60_000);
    const expired = await confirm.execute({ token: rawToken });
    expect(expired.isErr() && expired.error.code).toBe("identity.account_deletion_token_invalid");

    // Re-initiate (second send fails): the earlier valid link remains usable and consumes sibling tokens on confirmation.
    now = REQUESTED;
    failNextMail = true;
    await expect(
      initiate.execute({ email: "public.pg@futrob.com", locale: "en" }),
    ).resolves.toEqual({ accepted: true });

    const scheduled = await confirm.execute({ token: rawToken });
    expect(scheduled.isOk() && scheduled.value.state.kind).toBe("scheduled");
    expect(revokedSessions).toEqual([actorId]);

    // Reusing the token fails, and sibling unconsumed tokens for the actor were consumed too.
    const reused = await confirm.execute({ token: rawToken });
    expect(reused.isErr() && reused.error.code).toBe("identity.account_deletion_token_invalid");
    const unconsumed = await isolated.pool.query(
      `SELECT 1 FROM account_deletion_tokens WHERE actor_id = $1 AND consumed_at IS NULL`,
      [actorId],
    );
    expect(unconsumed.rows).toEqual([]);

    // Anonymizing removes account_deletion_tokens rows for the actor.
    await job().run.execute();
    const afterDelete = await isolated.pool.query(
      `SELECT 1 FROM account_deletion_tokens WHERE actor_id = $1`,
      [actorId],
    );
    expect(afterDelete.rows).toEqual([]);
  });

  it("serializes concurrent confirmations of two valid sibling links without deadlocking", async () => {
    const actorId = asActorId("actor-public-concurrent");
    await seedActors(isolated.pool, actorId);
    await isolated.pool.query(
      `INSERT INTO actor_contact_profiles (actor_id, display_name, email, updated_at)
       VALUES ($1, 'Concurrent PG', 'concurrent@futrob.com', $2)`,
      [actorId, REQUESTED],
    );

    const tokens = new PostgresPublicAccountDeletionTokenRepository(isolated.pool);
    const tokenService = new CryptoPublicAccountDeletionTokenService();
    const actorsByEmail = new PostgresActorByEmailReader(isolated.pool);
    const sent: string[] = [];
    const clock = { now: () => REQUESTED };
    let seq = 0;

    const initiate = new InitiatePublicAccountDeletionUseCase({
      actorsByEmail,
      accounts,
      tokens,
      tokenService,
      mail: {
        sendVerification: async (msg) => {
          const token = new URL(msg.confirmUrl).searchParams.get("token") ?? "";
          sent.push(token);
        },
      },
      confirmUrl: (rawToken) => `https://futrob.com/account/delete?token=${rawToken}`,
      clock,
      ids: { generate: () => `conc-tok-${++seq}` },
    });
    const confirm = new ConfirmPublicAccountDeletionUseCase({
      actorsByEmail,
      accounts,
      blockers: { listBlockers: async () => [] },
      sessions: { revokeAll: async () => undefined },
      tokens,
      tokenService,
      transaction: new PostgresTransactionPort(isolated.pool),
      clock,
    });

    await initiate.execute({ email: "concurrent@futrob.com", locale: "es" });
    await initiate.execute({ email: "concurrent@futrob.com", locale: "es" });
    expect(sent).toHaveLength(2);
    const [tokenA, tokenB] = sent;

    const outcomes = await Promise.all([
      confirm.execute({ token: tokenA! }),
      confirm.execute({ token: tokenB! }),
    ]);

    const okCount = outcomes.filter((outcome) => outcome.isOk()).length;
    const invalidCount = outcomes.filter(
      (outcome) =>
        outcome.isErr() && outcome.error.code === "identity.account_deletion_token_invalid",
    ).length;
    expect(okCount).toBe(1);
    expect(invalidCount).toBe(1);
    expect((await accounts.findState(actorId)).kind).toBe("scheduled");

    const remaining = await isolated.pool.query(
      `SELECT 1 FROM account_deletion_tokens WHERE actor_id = $1 AND consumed_at IS NULL`,
      [actorId],
    );
    expect(remaining.rows).toEqual([]);
  });
});
