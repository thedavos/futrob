import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg, { Client } from "pg";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { asActorId } from "@futrob/shared-kernel";
import { RATE_LIMIT_POLICY } from "@futrob/api-contracts";
import type { Pool, PoolClient } from "pg";
import {
  PostgresRateLimiter,
  RATE_LIMIT_LOCK_TIMEOUT_MS,
  withPoolConnection,
  type PostgresQueryable,
  type WithPostgres,
} from "./postgres-rate-limiter.ts";
import {
  createRateLimitPostgresPool,
  RATE_LIMIT_POOL_LIMITS,
  type RateLimitPoolLimits,
} from "../persistence/postgres.ts";
import {
  PostgresRateLimitWindowPurge,
  scheduleRateLimitWindowPurge,
} from "./rate-limit-window-purge.ts";
import type { RateLimitAttempt, RateLimitPolicies } from "./rate-limit-policies.ts";

const TEST_POLICIES: RateLimitPolicies = {
  [RATE_LIMIT_POLICY.eaClubSearch]: {
    windowSeconds: 60,
    actorMaxAttempts: 2,
    ipMaxAttempts: 3,
  },
  [RATE_LIMIT_POLICY.invitationAccept]: {
    windowSeconds: 900,
    actorMaxAttempts: 1,
    ipMaxAttempts: 1,
  },
  [RATE_LIMIT_POLICY.invitationPreview]: {
    windowSeconds: 900,
    actorMaxAttempts: 1,
    ipMaxAttempts: 1,
  },
  [RATE_LIMIT_POLICY.invitationPublicPreview]: {
    windowSeconds: 900,
    actorMaxAttempts: 1,
    ipMaxAttempts: 2,
  },
  [RATE_LIMIT_POLICY.playerInsights]: {
    windowSeconds: 60,
    actorMaxAttempts: 1,
    ipMaxAttempts: 1,
  },
  [RATE_LIMIT_POLICY.playerSearch]: {
    windowSeconds: 60,
    actorMaxAttempts: 1,
    ipMaxAttempts: 1,
  },
  [RATE_LIMIT_POLICY.publicAccountDeletion]: {
    windowSeconds: 900,
    actorMaxAttempts: 5,
    ipMaxAttempts: 5,
  },
  [RATE_LIMIT_POLICY.publicClubSearch]: {
    windowSeconds: 60,
    actorMaxAttempts: 1,
    ipMaxAttempts: 1,
  },
  [RATE_LIMIT_POLICY.publicResultGraphic]: {
    windowSeconds: 60,
    actorMaxAttempts: 1,
    ipMaxAttempts: 1,
  },
  [RATE_LIMIT_POLICY.publicCompetitionExplore]: {
    windowSeconds: 60,
    actorMaxAttempts: 1,
    ipMaxAttempts: 1,
  },
};

function attempt(input: Partial<RateLimitAttempt> = {}): RateLimitAttempt {
  return {
    policy: input.policy ?? RATE_LIMIT_POLICY.eaClubSearch,
    actorId: input.actorId === undefined ? asActorId("actor-1") : input.actorId,
    ipFingerprint: input.ipFingerprint ?? "1".repeat(64),
    nowMs: input.nowMs ?? 12_345,
  };
}

describe("PostgresRateLimiter statement", () => {
  type Sent = { text: string; values: readonly unknown[]; timeoutMs: number | undefined };

  function scriptedClient(rows: (values: readonly unknown[]) => readonly unknown[]) {
    const sent: Sent[] = [];
    const client: PostgresQueryable = {
      async query(text, values = [], options) {
        sent.push({ text, values, timeoutMs: options?.timeoutMs });
        return { rows: rows(values) };
      },
    };
    const withPostgres: WithPostgres = (run) => run(client);
    return { sent, withPostgres };
  }

  /** One row per subject sent, counted once. */
  const countedOnce = (values: readonly unknown[]) =>
    (values[2] as string[]).map((kind) => ({ subject_kind: kind, request_count: 1 }));

  it("counts the actor and then the IP window in one statement", async () => {
    const { sent, withPostgres } = scriptedClient(countedOnce);
    const limiter = new PostgresRateLimiter({
      withPostgres,
      fingerprintSecret: "dedicated-test-secret",
      policies: TEST_POLICIES,
    });

    await expect(limiter.check(attempt())).resolves.toEqual({ outcome: "allowed" });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.text).toMatch(
      /^\s*WITH\b[\s\S]*\bset_config\('lock_timeout'[\s\S]*\bINSERT\b[\s\S]*\bON CONFLICT\b[\s\S]*\bRETURNING\b/,
    );
    expect(sent[0]?.values[2]).toEqual(["actor", "ip"]);
    expect(sent[0]?.values[3]).toEqual([expect.stringMatching(/^[a-f0-9]{64}$/), "1".repeat(64)]);
    expect(sent[0]?.values[4]).toBe(`${RATE_LIMIT_LOCK_TIMEOUT_MS}ms`);
  });

  it("counts only the IP window for a signed-out attempt", async () => {
    const { sent, withPostgres } = scriptedClient(countedOnce);
    const limiter = new PostgresRateLimiter({
      withPostgres,
      fingerprintSecret: "dedicated-test-secret",
      policies: TEST_POLICIES,
    });

    await expect(limiter.check(attempt({ actorId: null }))).resolves.toEqual({
      outcome: "allowed",
    });
    expect(sent.map((statement) => statement.values[2])).toEqual([["ip"]]);
  });

  it("decides on the count of each subject", async () => {
    const { withPostgres } = scriptedClient(() => [
      { subject_kind: "actor", request_count: 1 },
      { subject_kind: "ip", request_count: 4 },
    ]);
    const limiter = new PostgresRateLimiter({
      withPostgres,
      fingerprintSecret: "dedicated-test-secret",
      policies: TEST_POLICIES,
    });

    await expect(limiter.check(attempt())).resolves.toMatchObject({
      outcome: "limited",
      limitedBy: "ip",
    });
  });

  it("gives the statement what is left of the budget after the connection checkout", async () => {
    let now = 0;
    const { sent, withPostgres: run } = scriptedClient(countedOnce);
    const limiter = new PostgresRateLimiter({
      withPostgres: (operation) => {
        now += 400;
        return run(operation);
      },
      fingerprintSecret: "dedicated-test-secret",
      policies: TEST_POLICIES,
      budgetMs: 2_500,
      monotonicNow: () => now,
    });

    await expect(limiter.check(attempt())).resolves.toEqual({ outcome: "allowed" });
    expect(sent.map((statement) => statement.timeoutMs)).toEqual([2_100]);
  });

  it("fails closed without sending the statement once the budget is spent", async () => {
    let now = 0;
    const { sent, withPostgres: run } = scriptedClient(countedOnce);
    const limiter = new PostgresRateLimiter({
      withPostgres: (operation) => {
        now += 2_500;
        return run(operation);
      },
      fingerprintSecret: "dedicated-test-secret",
      policies: TEST_POLICIES,
      budgetMs: 2_500,
      monotonicNow: () => now,
    });

    await expect(limiter.check(attempt())).rejects.toThrow("ran out of time");
    expect(sent).toEqual([]);
  });

  it("fails closed when a subject's count is missing", async () => {
    const { withPostgres } = scriptedClient(() => [{ subject_kind: "actor", request_count: 1 }]);
    const limiter = new PostgresRateLimiter({
      withPostgres,
      fingerprintSecret: "dedicated-test-secret",
      policies: TEST_POLICIES,
    });

    await expect(limiter.check(attempt())).rejects.toThrow("valid count");
  });

  it("rethrows a failed statement", async () => {
    const lockTimeout = Object.assign(new Error("lock timeout"), { code: "55P03" });
    const limiter = new PostgresRateLimiter({
      withPostgres: async () => {
        throw lockTimeout;
      },
      fingerprintSecret: "dedicated-test-secret",
      policies: TEST_POLICIES,
    });

    await expect(limiter.check(attempt())).rejects.toBe(lockTimeout);
  });

  it("rejects an IP fingerprint that is not a SHA-256 digest", async () => {
    const { sent, withPostgres } = scriptedClient(countedOnce);
    const limiter = new PostgresRateLimiter({
      withPostgres,
      fingerprintSecret: "dedicated-test-secret",
      policies: TEST_POLICIES,
    });

    await expect(limiter.check(attempt({ ipFingerprint: "203.0.113.9" }))).rejects.toThrow(
      "SHA-256",
    );
    expect(sent).toEqual([]);
  });
});

describe("scheduleRateLimitWindowPurge", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("purges on every tick, skips a tick while a run is in progress and reports failures", async () => {
    vi.useFakeTimers();
    const runs: number[] = [];
    const errors: unknown[] = [];
    let finishRun: () => void = () => undefined;
    let now = 1_000;
    const schedule = scheduleRateLimitWindowPurge({
      purge: {
        run: (nowMs) => {
          runs.push(nowMs);
          if (runs.length === 2) return Promise.reject(new Error("purge failed"));
          return new Promise((resolve) => {
            finishRun = () => resolve({ deleted: 0 });
          });
        },
      },
      nowMs: () => now,
      onError: (error) => errors.push(error),
      intervalMs: 100,
    });

    await vi.advanceTimersByTimeAsync(100);
    now = 2_000;
    await vi.advanceTimersByTimeAsync(100);
    expect(runs).toEqual([1_000]);

    finishRun();
    await vi.advanceTimersByTimeAsync(100);
    expect(runs).toEqual([1_000, 2_000]);
    expect(errors).toEqual([new Error("purge failed")]);

    await schedule.stop();
    await vi.advanceTimersByTimeAsync(500);
    expect(runs).toHaveLength(2);
  });
});

describe("withPoolConnection", () => {
  function fakePool() {
    const releases: unknown[] = [];
    const client = {
      query: async () => ({ rows: [] }),
      release: (error?: unknown) => {
        releases.push(error);
      },
    };
    // Only `connect` and the client's `query`/`release` are used.
    const pool = { connect: async () => client as unknown as PoolClient } as unknown as Pool;
    return { pool, releases };
  }

  it("returns the connection to the pool after a successful check", async () => {
    const { pool, releases } = fakePool();

    await expect(withPoolConnection(pool)(async () => "done")).resolves.toBe("done");
    expect(releases).toEqual([undefined]);
  });

  it("returns the connection after a Postgres error, which was rolled back", async () => {
    const { pool, releases } = fakePool();
    const lockTimeout = Object.assign(new Error("lock timeout"), { code: "55P03" });

    await expect(
      withPoolConnection(pool)(async () => {
        throw lockTimeout;
      }),
    ).rejects.toBe(lockTimeout);
    expect(releases).toEqual([undefined]);
  });

  it("destroys the connection after any other failure, in case its transaction is open", async () => {
    const { pool, releases } = fakePool();
    const failure = new Error("connection terminated");

    await expect(
      withPoolConnection(pool)(async () => {
        throw failure;
      }),
    ).rejects.toBe(failure);
    expect(releases).toEqual([failure]);
  });
});

const databaseUrl = process.env.TEST_DATABASE_URL;
const suite = describe.skipIf(!databaseUrl);
const schemas: string[] = [];
const pools: Pool[] = [];

suite("PostgresRateLimiter on Postgres (migration 0043)", () => {
  afterEach(async () => {
    await Promise.all(pools.splice(0).map((pool) => pool.end()));
    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    try {
      for (const schema of schemas.splice(0)) {
        await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      }
    } finally {
      await client.end();
    }
  });

  it("allows the first attempt", async () => {
    const { limiter } = await createLimiter();
    await expect(limiter.check(attempt())).resolves.toEqual({ outcome: "allowed" });
  });

  it("sends one statement per check and leaves no lock timeout on the pooled session", async () => {
    const { pool, policies } = await createLimiter(TEST_POLICIES, { max: 1 });
    const statements: string[] = [];
    const counted: WithPostgres = (run) =>
      withPoolConnection(pool)((client) =>
        run({
          query: (text, values, options) => {
            statements.push(text);
            return client.query(text, values, options);
          },
        }),
      );
    const limiter = new PostgresRateLimiter({
      withPostgres: counted,
      fingerprintSecret: "dedicated-test-secret",
      policies,
    });

    await limiter.check(attempt());
    await limiter.check(attempt({ actorId: null }));

    expect(statements).toHaveLength(2);
    // The one connection that ran both checks: the timeout lived only in each statement.
    const settings = await pool.query("SHOW lock_timeout");
    expect(settings.rows).toEqual([{ lock_timeout: "0" }]);
  });

  it("limits actor attempts once the actor window is full", async () => {
    const { limiter } = await createLimiter();
    await limiter.check(attempt());
    await limiter.check(attempt());

    await expect(limiter.check(attempt())).resolves.toEqual({
      outcome: "limited",
      limitedBy: "actor",
      retryAfterSeconds: expect.any(Number),
    });
  });

  it("limits signed-out attempts by IP alone", async () => {
    const { limiter, query } = await createLimiter();
    const anonymous = attempt({
      actorId: null,
      policy: RATE_LIMIT_POLICY.invitationPublicPreview,
    });
    await limiter.check(anonymous);
    await limiter.check(anonymous);

    await expect(limiter.check(anonymous)).resolves.toEqual({
      outcome: "limited",
      limitedBy: "ip",
      retryAfterSeconds: expect.any(Number),
    });
    const kinds = await query("SELECT DISTINCT subject_kind FROM app_rate_limit_windows");
    expect(kinds.rows).toEqual([{ subject_kind: "ip" }]);
  });

  it("leaves expired windows to the purge, so a check deletes nothing", async () => {
    const { limiter, query } = await createLimiter();
    await insertWindow(query, { fingerprint: "a".repeat(64), startedAt: 0 });

    await limiter.check(attempt({ nowMs: 1_800_000 }));

    const stale = await query(
      "SELECT COUNT(*)::int AS count FROM app_rate_limit_windows WHERE window_started_at = 0",
    );
    expect(stale.rows).toEqual([{ count: 1 }]);
  });

  it("gives up with a lock timeout instead of queueing behind a held counter row", async () => {
    const { limiter, connect } = await createLimiter(TEST_POLICIES, {}, { lockTimeoutMs: 50 });
    await limiter.check(attempt({ actorId: null }));
    const holder = await connect();
    try {
      await holder.query("BEGIN");
      await holder.query(
        "SELECT 1 FROM app_rate_limit_windows WHERE subject_kind = 'ip' FOR UPDATE",
      );

      await expect(limiter.check(attempt({ actorId: null }))).rejects.toMatchObject({
        code: "55P03",
      });
    } finally {
      await holder.query("ROLLBACK");
      await holder.end();
    }
  });

  it("counts neither subject when the IP counter is locked after the actor's was updated", async () => {
    const { limiter, query, connect } = await createLimiter(
      TEST_POLICIES,
      {},
      { lockTimeoutMs: 50 },
    );
    await limiter.check(attempt());
    const holder = await connect();
    try {
      await holder.query("BEGIN");
      await holder.query(
        "SELECT 1 FROM app_rate_limit_windows WHERE subject_kind = 'ip' FOR UPDATE",
      );

      await expect(limiter.check(attempt())).rejects.toMatchObject({ code: "55P03" });
    } finally {
      await holder.query("ROLLBACK");
      await holder.end();
    }
    const counts = await query(
      "SELECT subject_kind, request_count FROM app_rate_limit_windows ORDER BY subject_kind",
    );
    expect(counts.rows).toEqual([
      { subject_kind: "actor", request_count: 1 },
      { subject_kind: "ip", request_count: 1 },
    ]);
  });

  it("fails a burst of checks on a held counter without taking the product pool", async () => {
    const { limiter, connect } = await createLimiter(
      TEST_POLICIES,
      { max: 1, connectionTimeoutMillis: 200, statementTimeoutMillis: 2_000 },
      { lockTimeoutMs: 200 },
    );
    const productPool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
    pools.push(productPool);
    await limiter.check(attempt({ actorId: null }));
    const holder = await connect();
    try {
      await holder.query("BEGIN");
      await holder.query(
        "SELECT 1 FROM app_rate_limit_windows WHERE subject_kind = 'ip' FOR UPDATE",
      );

      const finished: string[] = [];
      const burst = Promise.allSettled(
        Array.from({ length: 3 }, () =>
          limiter.check(attempt({ actorId: null })).finally(() => finished.push("check")),
        ),
      );
      const product = await productPool
        .query("SELECT 1 AS ok")
        .finally(() => finished.push("product"));
      const outcomes = await burst;

      // The product query does not wait for any check to give up.
      expect(product.rows).toEqual([{ ok: 1 }]);
      expect(finished[0]).toBe("product");
      expect(outcomes.map((outcome) => outcome.status)).toEqual([
        "rejected",
        "rejected",
        "rejected",
      ]);
    } finally {
      await holder.query("ROLLBACK");
      await holder.end();
    }
  });

  it("atomically counts concurrent attempts without storing actor or IP subjects", async () => {
    const { limiter, query } = await createLimiter({
      ...TEST_POLICIES,
      [RATE_LIMIT_POLICY.eaClubSearch]: {
        windowSeconds: 60,
        actorMaxAttempts: 10,
        ipMaxAttempts: 100,
      },
    });

    const decisions = await Promise.all(
      Array.from({ length: 20 }, () =>
        limiter.check(attempt({ actorId: asActorId("sensitive-actor") })),
      ),
    );
    const rows = (
      await query(
        "SELECT subject_fingerprint, request_count FROM app_rate_limit_windows ORDER BY subject_kind",
      )
    ).rows as { subject_fingerprint: string; request_count: number }[];

    expect(decisions.filter((decision) => decision.outcome === "allowed")).toHaveLength(10);
    expect(decisions.filter((decision) => decision.outcome === "limited")).toHaveLength(10);
    expect(rows.map((row) => row.request_count)).toEqual([20, 20]);
    expect(rows.every((row) => /^[a-f0-9]{64}$/.test(row.subject_fingerprint))).toBe(true);
    expect(JSON.stringify(rows)).not.toContain("sensitive-actor");
  });

  it("does not deadlock when concurrent checks share an actor and differ in IP", async () => {
    const { limiter, query } = await createLimiter({
      ...TEST_POLICIES,
      [RATE_LIMIT_POLICY.eaClubSearch]: {
        windowSeconds: 60,
        actorMaxAttempts: 100,
        ipMaxAttempts: 100,
      },
    });

    await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        limiter.check(attempt({ ipFingerprint: String(index % 4).repeat(64) })),
      ),
    );

    const actor = await query(
      "SELECT request_count FROM app_rate_limit_windows WHERE subject_kind = 'actor'",
    );
    expect(actor.rows).toEqual([{ request_count: 20 }]);
  });
});

suite("PostgresRateLimitWindowPurge on Postgres (migration 0043)", () => {
  afterEach(async () => {
    await Promise.all(pools.splice(0).map((pool) => pool.end()));
    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    try {
      for (const schema of schemas.splice(0)) {
        await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      }
    } finally {
      await client.end();
    }
  });

  it("removes windows older than the longest policy and keeps the rest", async () => {
    const { pool, query, policies } = await createLimiter();
    await insertWindow(query, { fingerprint: "a".repeat(64), startedAt: 0 });
    await insertWindow(query, { fingerprint: "b".repeat(64), startedAt: 1_000_000 });
    const purge = new PostgresRateLimitWindowPurge({
      withPostgres: withPoolConnection(pool),
      policies,
    });

    // The longest test policy lasts 900 s: windows from before 1_800_000 - 900_000 expire.
    await expect(purge.run(1_800_000)).resolves.toEqual({ deleted: 1 });

    const remaining = await query("SELECT window_started_at FROM app_rate_limit_windows");
    expect(remaining.rows).toEqual([{ window_started_at: "1000000" }]);
  });

  it("deletes in bounded batches and stops at the run's batch budget", async () => {
    const { pool, query, policies } = await createLimiter();
    for (const digit of ["1", "2", "3", "4", "5"]) {
      await insertWindow(query, { fingerprint: digit.repeat(64), startedAt: 0 });
    }
    const purge = new PostgresRateLimitWindowPurge({
      withPostgres: withPoolConnection(pool),
      policies,
      batchSize: 2,
      maxBatches: 2,
    });

    await expect(purge.run(10_000_000)).resolves.toEqual({ deleted: 4 });
    await expect(purge.run(10_000_000)).resolves.toEqual({ deleted: 1 });
  });

  it("skips an expired window a check or another purge holds instead of waiting on it", async () => {
    const { pool, query, connect, policies } = await createLimiter();
    await insertWindow(query, { fingerprint: "9".repeat(64), startedAt: 0 });
    await insertWindow(query, { fingerprint: "8".repeat(64), startedAt: 0 });
    const purge = new PostgresRateLimitWindowPurge({
      withPostgres: withPoolConnection(pool),
      policies,
    });
    const holder = await connect();
    try {
      await holder.query("BEGIN");
      await holder.query(
        "SELECT 1 FROM app_rate_limit_windows WHERE subject_fingerprint = $1 FOR UPDATE",
        ["9".repeat(64)],
      );

      await expect(purge.run(10_000_000)).resolves.toEqual({ deleted: 1 });
    } finally {
      await holder.query("ROLLBACK");
      await holder.end();
    }
    const remaining = await query("SELECT subject_fingerprint FROM app_rate_limit_windows");
    expect(remaining.rows).toEqual([{ subject_fingerprint: "9".repeat(64) }]);
  });
});

suite("PostgresRateLimitWindowPurge without a reply", () => {
  afterEach(async () => {
    await Promise.all(pools.splice(0).map((pool) => pool.end()));
    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    try {
      for (const schema of schemas.splice(0)) {
        await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      }
    } finally {
      await client.end();
    }
  });

  it("gives up on a batch whose reply never comes, so later runs and the shutdown go on", async () => {
    const { pool, query, connect, policies } = await createLimiter(TEST_POLICIES, {
      statementTimeoutMillis: 60_000,
    });
    await insertWindow(query, { fingerprint: "7".repeat(64), startedAt: 0 });
    const purge = new PostgresRateLimitWindowPurge({
      withPostgres: withPoolConnection(pool),
      policies,
      batchTimeoutMs: 100,
    });
    const holder = await connect();
    let failed: (error: Error) => void = () => undefined;
    const firstFailure = new Promise<Error>((resolve) => {
      failed = resolve;
    });
    try {
      await holder.query("BEGIN");
      await holder.query("LOCK TABLE app_rate_limit_windows IN ACCESS EXCLUSIVE MODE");

      const schedule = scheduleRateLimitWindowPurge({
        purge,
        nowMs: () => 10_000_000,
        onError: (error) => failed(error),
        intervalMs: 10,
      });
      const failure = await firstFailure;
      await schedule.stop();

      expect(failure).not.toHaveProperty("code");
      // The connection still waiting on the lock was destroyed, not returned to the pool.
      expect(pool.idleCount).toBe(0);
    } finally {
      await holder.query("ROLLBACK");
      await holder.end();
    }
    await expect(purge.run(10_000_000)).resolves.toEqual({ deleted: expect.any(Number) });
  });
});

async function insertWindow(
  query: (text: string, values?: readonly unknown[]) => Promise<{ rows: readonly unknown[] }>,
  input: Readonly<{ fingerprint: string; startedAt: number }>,
) {
  await query(
    `INSERT INTO app_rate_limit_windows
      (policy, subject_kind, subject_fingerprint, window_started_at, request_count)
     VALUES ($1, 'ip', $2, $3, 1)`,
    [RATE_LIMIT_POLICY.eaClubSearch, input.fingerprint, input.startedAt],
  );
}

/** Fresh schema per test, checked through the production rate-limit pool settings. */
async function createLimiter(
  policies: RateLimitPolicies = TEST_POLICIES,
  limits: Partial<RateLimitPoolLimits> = {},
  options: Readonly<{ lockTimeoutMs?: number }> = {},
) {
  const schema = `rate_limit_${randomUUID().replaceAll("-", "")}`;
  schemas.push(schema);

  const connect = async () => {
    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    await client.query(`SET search_path TO "${schema}"`);
    return client;
  };

  const bootstrap = new Client({ connectionString: databaseUrl });
  await bootstrap.connect();
  await bootstrap.query(`CREATE SCHEMA "${schema}"`);
  await bootstrap.end();
  const setup = await connect();
  await setup.query(
    await readFile(
      new URL("../../../migrations/0043_auth_and_actors.sql", import.meta.url),
      "utf8",
    ),
  );
  await setup.end();

  const pool = createRateLimitPostgresPool({
    databaseUrl,
    onConnectionError: () => undefined,
    limits: { ...RATE_LIMIT_POOL_LIMITS, ...limits },
    options: `-c search_path=${schema}`,
  });
  if (!pool) throw new Error("TEST_DATABASE_URL is required");
  pools.push(pool);

  return {
    limiter: new PostgresRateLimiter({
      withPostgres: withPoolConnection(pool),
      fingerprintSecret: "dedicated-test-secret",
      policies,
      lockTimeoutMs: options.lockTimeoutMs,
    }),
    pool,
    policies,
    query: (text: string, values?: readonly unknown[]) =>
      pool.query(text, values ? [...values] : []),
    connect,
  };
}
