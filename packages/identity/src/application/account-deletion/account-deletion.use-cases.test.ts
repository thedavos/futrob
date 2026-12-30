import {
  asActorId,
  asCompetitionId,
  asTeamId,
  type ActorId,
  type DomainEvent,
} from "@futrob/shared-kernel";
import { describe, expect, it } from "vite-plus/test";
import type { AccountDeletionRepository } from "../../domain/ports/account-deletion.port.ts";
import type {
  AccountDeletionBlocker,
  AccountDeletionState,
} from "../../domain/value-objects/account-deletion.ts";
import {
  CancelAccountDeletionUseCase,
  ExecuteAccountDeletionUseCase,
  GetAccountDeletionStatusUseCase,
  RequestAccountDeletionUseCase,
} from "./account-deletion.use-cases.ts";
import {
  ConfirmPublicAccountDeletionUseCase,
  InitiatePublicAccountDeletionUseCase,
} from "./public-account-deletion.use-cases.ts";

const alex = asActorId("actor-alex");
const PASSWORD = "correct horse";
const REQUESTED = new Date("2026-11-10T09:00:00.000Z");
const DEADLINE = new Date("2026-12-10T09:00:00.000Z");

const captaincy: AccountDeletionBlocker = {
  kind: "active-captain",
  competitionId: asCompetitionId("comp-1"),
  competitionName: "Liga Norte",
  teamId: asTeamId("team-1"),
  teamName: "Halcones",
};

function world() {
  const states = new Map<ActorId, AccountDeletionState>();
  const deletedData = new Set<ActorId>();
  const signedIn = new Set<ActorId>([alex]);
  const blockers = new Map<ActorId, AccountDeletionBlocker[]>();
  const published: DomainEvent[] = [];
  const sessionsRevoked = new Set<ActorId>();
  const erasing = new Set<ActorId>();
  const erasedIdentities = new Set<ActorId>();
  let now = REQUESTED;
  let failNextPublish = false;
  let authDown = false;
  const revokeFails = new Set<ActorId>();
  let beforeErase: () => Promise<void> = async () => undefined;
  let afterCancel: () => Promise<void> = async () => undefined;

  const accounts: AccountDeletionRepository = {
    findState: async (actorId) => states.get(actorId) ?? { kind: "active" },
    schedule: async ({ actorId, requestedAt, scheduledFor }) => {
      states.set(actorId, { kind: "scheduled", requestedAt, scheduledFor });
    },
    cancel: async (actorId) => {
      if (states.get(actorId)?.kind !== "scheduled") return "not-scheduled";
      if (erasing.has(actorId)) return "erasing";
      states.delete(actorId);
      sessionsRevoked.delete(actorId);
      await afterCancel();
      return "cancelled";
    },
    lockForErasure: async ({ actorId, now: at }) => {
      const state = states.get(actorId);
      if (state?.kind !== "scheduled") return "not-due";
      if (erasing.has(actorId)) return "erasing";
      if (state.scheduledFor > at || !sessionsRevoked.has(actorId)) return "not-due";
      return "pending";
    },
    markErasureStarted: async ({ actorId }) => {
      if (states.get(actorId)?.kind === "scheduled") erasing.add(actorId);
    },
    markSessionsRevoked: async ({ actorId }) => {
      if (states.get(actorId)?.kind === "scheduled") sessionsRevoked.add(actorId);
    },
    listPendingSessionRevocations: async () =>
      [...states].flatMap(([actorId, state]) =>
        state.kind === "scheduled" && !sessionsRevoked.has(actorId) ? [actorId] : [],
      ),
    listDue: async ({ now: at, limit, exclude }) =>
      [...states]
        .flatMap(([actorId, state]) =>
          state.kind === "scheduled" && state.scheduledFor <= at && !exclude.includes(actorId)
            ? [actorId]
            : [],
        )
        .slice(0, limit),
    anonymize: async ({ actorId, deletedAt }) => {
      const state = states.get(actorId);
      if (state?.kind !== "scheduled" || state.scheduledFor > deletedAt) return false;
      deletedData.add(actorId);
      states.set(actorId, { kind: "deleted", deletedAt });
      return true;
    },
  };

  // Mirrors a database transaction: a failure restores the state from before the callback.
  const transaction = {
    runInTransaction: async <T>(operation: () => Promise<T>): Promise<T> => {
      const snapshot = {
        states: new Map(states),
        deleted: new Set(deletedData),
        erasing: new Set(erasing),
      };
      const before = published.length;
      try {
        return await operation();
      } catch (error) {
        states.clear();
        for (const [key, value] of snapshot.states) states.set(key, value);
        deletedData.clear();
        for (const key of snapshot.deleted) deletedData.add(key);
        erasing.clear();
        for (const key of snapshot.erasing) erasing.add(key);
        published.length = before;
        throw error;
      }
    },
  };

  const deps = {
    accounts,
    blockers: { listBlockers: async (actorId: ActorId) => blockers.get(actorId) ?? [] },
    credentials: {
      verifyPassword: async ({ password }: { password: string }) => password === PASSWORD,
    },
    sessions: {
      revokeAll: async (actorId: ActorId) => {
        if (authDown || revokeFails.has(actorId)) throw new Error("auth service unavailable");
        signedIn.delete(actorId);
      },
    },
    identityEraser: {
      eraseIdentity: async (actorId: ActorId) => {
        await beforeErase();
        erasedIdentities.add(actorId);
        signedIn.delete(actorId);
      },
    },
    events: {
      publish: async (event: DomainEvent) => {
        if (failNextPublish) {
          failNextPublish = false;
          throw new Error("teams cleanup failed");
        }
        published.push(event);
      },
      publishMany: async () => undefined,
    },
    transaction,
    clock: { now: () => now },
  };

  return {
    deps,
    states,
    erasedIdentities,
    revokeFails,
    setAuthDown: (down: boolean) => {
      authDown = down;
    },
    beforeErase: (hook: () => Promise<void>) => {
      beforeErase = hook;
    },
    afterCancel: (hook: () => Promise<void>) => {
      afterCancel = hook;
    },
    deletedData,
    signedIn,
    blockers,
    published,
    setNow: (at: Date) => {
      now = at;
    },
    failNextPublish: () => {
      failNextPublish = true;
    },
    request: (password = PASSWORD) =>
      new RequestAccountDeletionUseCase(deps).execute({ actorId: alex, password }),
    cancel: () =>
      new CancelAccountDeletionUseCase(accounts, deps.blockers).execute({ actorId: alex }),
    status: () =>
      new GetAccountDeletionStatusUseCase(accounts, deps.blockers).execute({ actorId: alex }),
    runJob: () => new ExecuteAccountDeletionUseCase(deps).execute(),
  };
}

describe("account deletion", () => {
  it("schedules deletion 30 days out and signs the account out everywhere", async () => {
    const w = world();

    const result = await w.request();

    expect(result.isOk() && result.value).toEqual({
      state: { kind: "scheduled", requestedAt: REQUESTED, scheduledFor: DEADLINE },
      blockers: [],
    });
    expect(w.signedIn.has(alex)).toBe(false);
    expect((await w.status()).unwrap()).toEqual({
      state: { kind: "scheduled", requestedAt: REQUESTED, scheduledFor: DEADLINE },
      blockers: [],
    });
  });

  it("refuses a wrong password without scheduling anything", async () => {
    const w = world();

    const result = await w.request("guess");

    expect(!result.isOk() && result.error.code).toBe("identity.reauthentication_failed");
    expect(w.signedIn.has(alex)).toBe(true);
    expect((await w.status()).unwrap()).toEqual({ state: { kind: "active" }, blockers: [] });
  });

  it("explains an active captaincy instead of scheduling", async () => {
    const w = world();
    w.blockers.set(alex, [captaincy]);

    const result = await w.request();

    expect(!result.isOk() && result.error).toMatchObject({
      code: "identity.account_deletion_blocked",
      details: { blockers: [captaincy] },
    });
    expect((await w.status()).unwrap()).toEqual({
      state: { kind: "active" },
      blockers: [captaincy],
    });
  });

  it("keeps the original deadline when the request is repeated", async () => {
    const w = world();
    await w.request();
    w.setNow(new Date("2026-11-20T09:00:00.000Z"));

    const again = await w.request();

    expect(again.isOk() && again.value.state).toEqual({
      kind: "scheduled",
      requestedAt: REQUESTED,
      scheduledFor: DEADLINE,
    });
  });

  it("restores the account as it was when cancelled during the grace period", async () => {
    const w = world();
    await w.request();

    expect((await w.cancel()).unwrap()).toEqual({ state: { kind: "active" }, blockers: [] });
    expect((await w.cancel()).unwrap()).toEqual({ state: { kind: "active" }, blockers: [] });

    w.setNow(new Date("2027-01-01T00:00:00.000Z"));
    await expect(w.runJob()).resolves.toEqual({
      deleted: 0,
      postponed: 0,
      revocationsFailed: 0,
      erasuresFailed: 0,
    });
    expect(w.deletedData.has(alex)).toBe(false);
  });

  it("deletes only once the deadline passes, and a second run changes nothing", async () => {
    const w = world();
    await w.request();

    w.setNow(new Date("2026-12-10T08:59:59.999Z"));
    await expect(w.runJob()).resolves.toEqual({
      deleted: 0,
      postponed: 0,
      revocationsFailed: 0,
      erasuresFailed: 0,
    });
    expect(w.deletedData.has(alex)).toBe(false);

    w.setNow(DEADLINE);
    await expect(w.runJob()).resolves.toEqual({
      deleted: 1,
      postponed: 0,
      revocationsFailed: 0,
      erasuresFailed: 0,
    });
    expect(w.deletedData.has(alex)).toBe(true);
    expect(w.published).toEqual([
      {
        eventName: "identity.actor-deleted",
        occurredAt: DEADLINE.toISOString(),
        payload: { actorId: alex },
      },
    ]);

    await expect(w.runJob()).resolves.toEqual({
      deleted: 0,
      postponed: 0,
      revocationsFailed: 0,
      erasuresFailed: 0,
    });
    expect(w.published).toHaveLength(1);
  });

  it("says a deleted account is gone instead of reporting it active", async () => {
    const w = world();
    await w.request();
    w.setNow(DEADLINE);
    await w.runJob();

    for (const outcome of [await w.status(), await w.cancel()]) {
      expect(outcome.isErr() && outcome.error.code).toBe("identity.account_deleted");
    }
  });

  it("postpones a due deletion while a blocker that appeared in the grace period remains", async () => {
    const w = world();
    await w.request();
    w.blockers.set(alex, [captaincy]);
    w.setNow(DEADLINE);

    await expect(w.runJob()).resolves.toEqual({
      deleted: 0,
      postponed: 1,
      revocationsFailed: 0,
      erasuresFailed: 0,
    });
    expect(w.deletedData.has(alex)).toBe(false);

    w.blockers.delete(alex);
    await expect(w.runJob()).resolves.toEqual({
      deleted: 1,
      postponed: 0,
      revocationsFailed: 0,
      erasuresFailed: 0,
    });
  });

  it("leaves the account scheduled when a reaction fails, so the next run completes it", async () => {
    const w = world();
    await w.request();
    w.setNow(DEADLINE);
    w.failNextPublish();

    await expect(w.runJob()).resolves.toMatchObject({ deleted: 0, erasuresFailed: 1 });
    expect(w.deletedData.has(alex)).toBe(false);
    expect(w.states.get(alex)?.kind).toBe("scheduled");

    await expect(w.runJob()).resolves.toEqual({
      deleted: 1,
      postponed: 0,
      revocationsFailed: 0,
      erasuresFailed: 0,
    });
    expect(w.published).toHaveLength(1);
  });

  it("applies a configured grace period", async () => {
    const w = world();

    const result = await new RequestAccountDeletionUseCase({ ...w.deps, graceDays: 7 }).execute({
      actorId: alex,
      password: PASSWORD,
    });

    expect(result.isOk() && result.value.state).toEqual({
      kind: "scheduled",
      requestedAt: REQUESTED,
      scheduledFor: new Date("2026-11-17T09:00:00.000Z"),
    });
  });

  it("erases auth-owned identity via ActorIdentityEraserPort and rolls back if erasure fails", async () => {
    const w = world();
    await w.request();
    w.setNow(DEADLINE);

    let failOnce = true;
    const erased: ActorId[] = [];
    const runWithEraser = () =>
      new ExecuteAccountDeletionUseCase({
        ...w.deps,
        identityEraser: {
          eraseIdentity: async (actorId) => {
            if (failOnce) {
              failOnce = false;
              throw new Error("auth service unavailable");
            }
            erased.push(actorId);
          },
        },
      }).execute();

    await expect(runWithEraser()).resolves.toMatchObject({ deleted: 0, erasuresFailed: 1 });
    expect(w.states.get(alex)?.kind).toBe("scheduled");
    expect(w.deletedData.has(alex)).toBe(false);

    await expect(runWithEraser()).resolves.toEqual({
      deleted: 1,
      postponed: 0,
      revocationsFailed: 0,
      erasuresFailed: 0,
    });
    expect(erased).toEqual([alex]);
    expect(w.states.get(alex)?.kind).toBe("deleted");
  });

  it("keeps credentials when a cancel commits before the job reaches the point of no return", async () => {
    const w = world();
    await w.request();
    w.setNow(DEADLINE);
    const cancel = new CancelAccountDeletionUseCase(w.deps.accounts, w.deps.blockers);
    const listDue = w.deps.accounts.listDue;
    // The cancel lands between the job listing the account and claiming it.
    const job = new ExecuteAccountDeletionUseCase({
      ...w.deps,
      accounts: {
        ...w.deps.accounts,
        listDue: async (input) => {
          const due = await listDue(input);
          await cancel.execute({ actorId: alex });
          return due;
        },
      },
    });

    await expect(job.execute()).resolves.toEqual({
      deleted: 0,
      postponed: 0,
      revocationsFailed: 0,
      erasuresFailed: 0,
    });
    expect(w.erasedIdentities.has(alex)).toBe(false);
    expect((await w.status()).unwrap().state).toEqual({ kind: "active" });
  });

  it("finishes the deletion when a cancel arrives after credentials started being erased", async () => {
    const w = world();
    await w.request();
    w.setNow(DEADLINE);
    let lateCancel: Awaited<ReturnType<typeof w.cancel>> | undefined;
    w.beforeErase(async () => {
      lateCancel = await w.cancel();
      w.blockers.set(alex, [captaincy]);
    });

    await expect(w.runJob()).resolves.toEqual({
      deleted: 1,
      postponed: 0,
      revocationsFailed: 0,
      erasuresFailed: 0,
    });
    expect(lateCancel?.isErr() && lateCancel.error.code).toBe(
      "identity.account_deletion_in_progress",
    );
    expect(w.erasedIdentities.has(alex)).toBe(true);
    expect(w.states.get(alex)?.kind).toBe("deleted");
  });

  it("resumes an erasure that failed after the point of no return, without re-checking blockers", async () => {
    const w = world();
    await w.request();
    w.setNow(DEADLINE);
    w.failNextPublish();

    await expect(w.runJob()).resolves.toMatchObject({ deleted: 0, erasuresFailed: 1 });
    expect(w.erasedIdentities.has(alex)).toBe(true);
    await w.cancel();
    w.blockers.set(alex, [captaincy]);

    await expect(w.runJob()).resolves.toEqual({
      deleted: 1,
      postponed: 0,
      revocationsFailed: 0,
      erasuresFailed: 0,
    });
    expect(w.states.get(alex)?.kind).toBe("deleted");
  });

  it("retries a session revocation that auth could not confirm and holds the deletion until then", async () => {
    const w = world();
    w.setAuthDown(true);
    await expect(w.request()).rejects.toThrow("auth service unavailable");
    expect(w.signedIn.has(alex)).toBe(true);
    expect(w.states.get(alex)?.kind).toBe("scheduled");

    w.setNow(DEADLINE);
    await expect(w.runJob()).resolves.toEqual({
      deleted: 0,
      postponed: 0,
      revocationsFailed: 1,
      erasuresFailed: 0,
    });
    expect(w.erasedIdentities.has(alex)).toBe(false);

    w.setAuthDown(false);
    w.setNow(new Date("2026-11-11T09:00:00.000Z"));
    await expect(w.runJob()).resolves.toEqual({
      deleted: 0,
      postponed: 0,
      revocationsFailed: 0,
      erasuresFailed: 0,
    });
    expect(w.signedIn.has(alex)).toBe(false);

    w.setNow(DEADLINE);
    await expect(w.runJob()).resolves.toEqual({
      deleted: 1,
      postponed: 0,
      revocationsFailed: 0,
      erasuresFailed: 0,
    });
  });

  it("keeps one failing revocation from stopping the rest of the run", async () => {
    const w = world();
    const [bea, cruz] = [asActorId("actor-bea"), asActorId("actor-cruz")];
    const schedule = (actorId: ActorId) =>
      new RequestAccountDeletionUseCase(w.deps).execute({ actorId, password: PASSWORD });
    await schedule(cruz);
    w.setNow(new Date("2026-12-01T09:00:00.000Z"));
    w.setAuthDown(true);
    await expect(w.request()).rejects.toThrow("auth service unavailable");
    await expect(schedule(bea)).rejects.toThrow("auth service unavailable");
    w.setAuthDown(false);
    w.revokeFails.add(alex);

    w.setNow(new Date("2027-01-01T00:00:00.000Z"));
    await expect(w.runJob()).resolves.toEqual({
      deleted: 2,
      postponed: 0,
      revocationsFailed: 1,
      erasuresFailed: 0,
    });

    expect(w.states.get(alex)?.kind).toBe("scheduled");
    expect(w.erasedIdentities.has(alex)).toBe(false);
    expect(w.states.get(bea)?.kind).toBe("deleted");
    expect(w.states.get(cruz)?.kind).toBe("deleted");
  });

  it("keeps an account that always fails from holding back the ones due after it", async () => {
    const w = world();
    const bea = asActorId("actor-bea");
    await w.request();
    await new RequestAccountDeletionUseCase(w.deps).execute({ actorId: bea, password: PASSWORD });
    w.setNow(DEADLINE);
    const failures: unknown[] = [];
    const outage = new Error("auth service unavailable");
    const job = new ExecuteAccountDeletionUseCase({
      ...w.deps,
      identityEraser: {
        eraseIdentity: async (actorId) => {
          if (actorId === alex) throw outage;
        },
      },
      onErasureError: (cause) => failures.push(cause),
    });

    await expect(job.execute()).resolves.toMatchObject({ deleted: 1, erasuresFailed: 1 });
    expect(w.states.get(alex)?.kind).toBe("scheduled");
    expect(w.states.get(bea)?.kind).toBe("deleted");
    expect(failures).toEqual([outage]);
  });

  it("reaches due accounts behind a full batch of postponed ones", async () => {
    const w = world();
    const others = ["bea", "cruz", "dani"].map((name) => asActorId(`actor-${name}`));
    for (const actorId of [alex, ...others]) {
      await new RequestAccountDeletionUseCase(w.deps).execute({ actorId, password: PASSWORD });
    }
    w.blockers.set(alex, [captaincy]);
    w.blockers.set(others[0]!, [captaincy]);
    w.setNow(DEADLINE);
    const run = () => new ExecuteAccountDeletionUseCase({ ...w.deps, batchSize: 1 }).execute();

    await expect(run()).resolves.toMatchObject({ deleted: 1, postponed: 2 });
    expect(w.states.get(others[2]!)?.kind).toBe("scheduled");
    await expect(run()).resolves.toMatchObject({ deleted: 1, postponed: 2 });
    expect(others.map((actorId) => w.states.get(actorId)?.kind)).toEqual([
      "scheduled",
      "deleted",
      "deleted",
    ]);
  });

  it("reports a cancel as done even when a new request schedules right after it", async () => {
    const w = world();
    await w.request();
    w.setNow(new Date("2026-11-12T09:00:00.000Z"));
    w.afterCancel(async () => {
      w.afterCancel(async () => undefined);
      await w.request();
    });

    const cancelled = await w.cancel();

    expect(cancelled.isOk() && cancelled.value.state).toEqual({
      kind: "scheduled",
      requestedAt: new Date("2026-11-12T09:00:00.000Z"),
      scheduledFor: new Date("2026-12-12T09:00:00.000Z"),
    });
  });

  it("initiates public deletion uniformly, enforces blockers, and schedules on valid one-time token", async () => {
    const w = world();
    const sent: Array<{ to: string; confirmUrl: string }> = [];
    let currentEmail = "alex@futrob.com";
    let failNextMail = false;
    const deliveryErrors: unknown[] = [];
    const tokens = new Map<
      string,
      { actorId: ActorId; email: string; expiresAt: Date; consumedAt: Date | null }
    >();
    const tokenRepo = {
      async create(input: {
        id: string;
        actorId: ActorId;
        email: string;
        tokenHash: string;
        createdAt: Date;
        expiresAt: Date;
      }) {
        tokens.set(input.tokenHash, {
          actorId: input.actorId,
          email: input.email,
          expiresAt: input.expiresAt,
          consumedAt: null,
        });
      },
      async findActiveByHash(input: { tokenHash: string; now: Date }) {
        const row = tokens.get(input.tokenHash);
        if (
          !row ||
          row.consumedAt !== null ||
          row.expiresAt <= input.now ||
          row.email !== currentEmail
        ) {
          return null;
        }
        return { actorId: row.actorId, email: row.email };
      },
      async consumeByHash(input: { tokenHash: string; now: Date }) {
        const row = tokens.get(input.tokenHash);
        if (
          !row ||
          row.consumedAt !== null ||
          row.expiresAt <= input.now ||
          row.email !== currentEmail
        ) {
          return null;
        }
        row.consumedAt = input.now;
        for (const sibling of tokens.values()) {
          if (sibling.actorId === row.actorId && sibling.consumedAt === null) {
            sibling.consumedAt = input.now;
          }
        }
        return { actorId: row.actorId, email: row.email };
      },
    };
    let seq = 0;
    const tokenService = {
      generate: () => {
        const rawToken = `raw-token-${++seq}`;
        return { rawToken, tokenHash: `hash-${rawToken}` };
      },
      hash: (rawToken: string) => `hash-${rawToken}`,
    };
    const actorsByEmail = {
      findActiveByEmail: async (email: string) =>
        email === currentEmail ? { actorId: alex, displayName: "Alex", email: currentEmail } : null,
    };
    const initiate = new InitiatePublicAccountDeletionUseCase({
      actorsByEmail,
      accounts: w.deps.accounts,
      tokens: tokenRepo,
      tokenService,
      mail: {
        sendVerification: async (msg) => {
          if (failNextMail) {
            failNextMail = false;
            throw new Error("provider outage");
          }
          sent.push({ to: msg.to, confirmUrl: msg.confirmUrl });
        },
      },
      confirmUrl: (raw) => `https://futrob.com/account/delete?token=${raw}`,
      clock: w.deps.clock,
      ids: { generate: () => `id-${++seq}` },
      onDeliveryError: (cause) => deliveryErrors.push(cause),
    });
    const confirm = new ConfirmPublicAccountDeletionUseCase({
      actorsByEmail,
      accounts: w.deps.accounts,
      blockers: w.deps.blockers,
      sessions: w.deps.sessions,
      tokens: tokenRepo,
      tokenService,
      transaction: { runInTransaction: (fn) => fn() },
      clock: w.deps.clock,
    });

    // Uniform response for missing and existing email.
    expect(await initiate.execute({ email: "unknown@futrob.com", locale: "es" })).toEqual({
      accepted: true,
    });
    expect(sent).toHaveLength(0);

    expect(await initiate.execute({ email: "ALEX@futrob.com", locale: "es" })).toEqual({
      accepted: true,
    });
    expect(sent).toHaveLength(1);
    const firstToken = sent[0]!.confirmUrl.split("token=")[1] ?? "";
    expect(firstToken).toBe("raw-token-1");

    // A second request whose delivery fails keeps the uniform response and preserves the first link.
    failNextMail = true;
    expect(await initiate.execute({ email: "alex@futrob.com", locale: "es" })).toEqual({
      accepted: true,
    });
    expect(deliveryErrors).toHaveLength(1);

    // Changing the account's email invalidates tokens issued for the old address before exposing blockers or revoking sessions.
    w.blockers.set(alex, [captaincy]);
    currentEmail = "alex.new@futrob.com";
    const staleEmailConfirm = await confirm.execute({ token: firstToken });
    expect(staleEmailConfirm.isErr() && staleEmailConfirm.error.code).toBe(
      "identity.account_deletion_token_invalid",
    );
    expect(w.signedIn.has(alex)).toBe(true);
    expect((await w.status()).unwrap().state).toEqual({ kind: "active" });

    // Restoring ownership (or using a link issued to the current address) enforces blockers first.
    currentEmail = "alex@futrob.com";
    const blocked = await confirm.execute({ token: firstToken });
    expect(blocked.isErr() && blocked.error.code).toBe("identity.account_deletion_blocked");

    // Once blockers are resolved, confirmation schedules deletion, revokes sessions, and consumes token.
    w.blockers.delete(alex);
    const scheduled = await confirm.execute({ token: firstToken });
    expect(scheduled.isOk() && scheduled.value.state).toEqual({
      kind: "scheduled",
      requestedAt: REQUESTED,
      scheduledFor: DEADLINE,
    });
    expect(w.signedIn.has(alex)).toBe(false);

    // Second confirmation with same token fails.
    const replay = await confirm.execute({ token: firstToken });
    expect(replay.isErr() && replay.error.code).toBe("identity.account_deletion_token_invalid");
  });
});
