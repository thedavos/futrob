import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vite-plus/test";
import { Pool } from "pg";
import type {
  ProviderHealthEvent,
  ProviderHealthOutcome,
  QueuedProviderSyncJob,
} from "@futrob/game-data";
import { PostgresProviderHealthRepository } from "./health/provider-health.repository.ts";
import { PostgresProviderSyncJobRepository } from "./jobs/postgres-provider-sync-job.repository.ts";
import { PostgresProviderResponseCache } from "./resilience/provider-response-cache.ts";
import { PostgresProviderCircuitBreaker } from "./resilience/postgres-provider-circuit-breaker.ts";

const databaseUrl = process.env.TEST_DATABASE_URL;
const schema = `provider_reliability_${randomUUID().replaceAll("-", "")}`;
let admin: Pool;
let pool: Pool;

describe.skipIf(!databaseUrl)("provider reliability Postgres", () => {
  beforeAll(async () => {
    admin = new Pool({ connectionString: databaseUrl });
    await admin.query(`CREATE SCHEMA "${schema}"`);
    pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${schema}` });
    for (const migration of [
      "0026_provider_sync_jobs.sql",
      "0027_provider_resilience.sql",
      "0028_provider_health.sql",
      "0049_provider_sync_ingestion_checkpoint.sql",
    ]) {
      const sql = await readFile(
        new URL(`../../../migrations/${migration}`, import.meta.url),
        "utf8",
      );
      await pool.query(sql);
    }
  });

  afterAll(async () => {
    await pool?.end();
    if (admin) {
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await admin.end();
    }
  });

  it("purges expired profile windows in bounded batches without disturbing live refreshes", async () => {
    const cache = new PostgresProviderResponseCache(pool);
    const now = new Date("2026-08-11T00:00:00Z");
    const fresh = new Date("2026-08-11T00:01:00Z");
    for (const key of ["expired-a", "expired-b", "live", "refreshing", "metadata"]) {
      const lease = {
        key,
        providerKey: "ea-clubs",
        operation: key === "metadata" ? "club-info" : "profile-matches",
        token: "claim",
        now,
        leaseExpiresAt: fresh,
      };
      await cache.tryAcquireRefresh(lease);
      const until = key === "live" ? fresh : now;
      await cache.write({ ...lease, value: [], freshUntil: until, staleUntil: until });
      if (key === "refreshing") await cache.tryAcquireRefresh(lease);
    }
    expect(await cache.purgeExpiredProfiles(now, 1)).toBe(1);
    expect(await cache.purgeExpiredProfiles(now)).toBe(1);
    for (const key of ["expired-a", "expired-b"]) expect(await cache.read(key)).toBeNull();
    for (const key of ["live", "refreshing", "metadata"])
      expect(await cache.read(key)).not.toBeNull();
    expect(await cache.purgeExpiredProfiles(fresh)).toBe(2);
  });

  describe("provider health snapshot", () => {
    const now = new Date("2026-08-11T20:00:00.000Z");
    const windowStart = new Date("2026-08-10T20:00:00.000Z");
    const beforeWindow = new Date("2026-08-10T19:59:59.999Z");
    let health: PostgresProviderHealthRepository;

    beforeEach(async () => {
      await pool.query("TRUNCATE provider_health_events, provider_circuit_state");
      health = new PostgresProviderHealthRepository(
        pool,
        new PostgresProviderCircuitBreaker(pool),
        { now: () => now },
      );
    });

    it("counts cache lookups in the provider's 24 hour window when there are no real calls", async () => {
      await health.record(healthEvent("cache_hit", now));
      await health.record(healthEvent("cache_hit", windowStart));
      await health.record(healthEvent("cache_miss", now));
      await health.record(healthEvent("cache_stale", now));
      await health.record(healthEvent("circuit_half_open", now));
      for (const outcome of ["cache_hit", "cache_miss", "cache_stale"] as const) {
        await health.record(healthEvent(outcome, beforeWindow));
        await health.record({ ...healthEvent(outcome, now), providerKey: "manual" });
      }

      expect(await health.getSnapshot("ea-clubs")).toEqual({
        providerKey: "ea-clubs",
        status: "unknown",
        circuitState: "closed",
        observedAt: now,
        windowStartedAt: windowStart,
        sampleSize: 0,
        lastSuccessfulAt: null,
        lastFailureAt: null,
        averageLatencyMs: null,
        successCount: 0,
        failureCount: 0,
        cache: { hits: 2, misses: 1, stale: 1 },
      });
    });

    it("keeps the latest 1,000 real calls whatever the cache volume", async () => {
      const lastSuccessfulAt = new Date("2026-08-11T10:00:00.000Z");
      const lastFailureAt = new Date("2026-08-11T10:00:01.000Z");
      // 1,005 successes, one per second; the oldest six must fall out of the sample.
      await pool.query(
        `INSERT INTO provider_health_events
           (id, provider_key, operation, outcome, latency_ms, occurred_at)
         SELECT 'call-' || n, 'ea-clubs', '/clubs/info', 'success',
                CASE WHEN n >= 999 THEN 900000 ELSE 100 END,
                $1::timestamptz - n * interval '1 second'
         FROM generate_series(0, 1004) AS n`,
        [lastSuccessfulAt.toISOString()],
      );
      await health.record({ ...healthEvent("timeout", lastFailureAt), latencyMs: 1_100 });
      const callsOnly = await health.getSnapshot("ea-clubs");
      expect(callsOnly).toMatchObject({
        status: "degraded",
        sampleSize: 1_000,
        successCount: 999,
        failureCount: 1,
        averageLatencyMs: 101,
        lastSuccessfulAt,
        lastFailureAt,
        cache: { hits: 0, misses: 0, stale: 0 },
      });

      // Newer than every real call and beyond the sample cap for each outcome.
      await pool.query(
        `INSERT INTO provider_health_events
           (id, provider_key, operation, outcome, latency_ms, occurred_at)
         SELECT outcome || '-' || n, 'ea-clubs', 'club-info', outcome, 5000, $1::timestamptz
         FROM (VALUES ('cache_hit', 1500), ('cache_miss', 1200), ('cache_stale', 1100))
                AS volume (outcome, total),
              LATERAL generate_series(1, total) AS n`,
        [now.toISOString()],
      );

      expect(await health.getSnapshot("ea-clubs")).toEqual({
        ...callsOnly,
        cache: { hits: 1_500, misses: 1_200, stale: 1_100 },
      });
    });
  });

  it("rejects a stale checkpoint writer and retains an empty ingestion across reclaim", async () => {
    const jobs = new PostgresProviderSyncJobRepository(pool);
    await jobs.enqueue({ ...queuedJob(), id: "checkpoint-job", dedupeKey: "checkpoint-dedupe" });
    const claim = await jobs.claimNext({
      jobId: "checkpoint-job",
      now: new Date("2026-08-11T20:00:00.000Z"),
      leaseToken: "checkpoint-lease",
      leaseExpiresAt: new Date("2026-08-11T20:01:30.000Z"),
    });
    expect(claim).toMatchObject({ status: "running", attempt: 1 });
    expect(
      await jobs.recordIngestion({
        id: "checkpoint-job",
        leaseToken: "stale-lease",
        matches: [],
      }),
    ).toBe(false);
    expect((await jobs.findById("checkpoint-job"))?.ingestedMatches).toBeUndefined();
    expect(
      await jobs.recordIngestion({
        id: "checkpoint-job",
        leaseToken: "checkpoint-lease",
        matches: [],
      }),
    ).toBe(true);
    const reclaimed = await jobs.claimNext({
      jobId: "checkpoint-job",
      now: new Date("2026-08-11T20:01:31.000Z"),
      leaseToken: "new-lease",
      leaseExpiresAt: new Date("2026-08-11T20:03:00.000Z"),
    });
    expect(reclaimed).toMatchObject({ status: "running", attempt: 2, ingestedMatches: [] });
    expect(
      await jobs.recordIngestion({
        id: "checkpoint-job",
        leaseToken: "new-lease",
        matches: [],
      }),
    ).toBe(false);
  });

  it("claims one attempt and rejects a stale half-open completion", async () => {
    const jobs = new PostgresProviderSyncJobRepository(pool);
    await jobs.enqueue(queuedJob());
    const now = new Date("2026-08-11T20:00:00.000Z");
    const claims = await Promise.all([
      jobs.claimNext({
        jobId: "job-1",
        now,
        leaseToken: "lease-a",
        leaseExpiresAt: new Date("2026-08-11T20:01:30.000Z"),
      }),
      jobs.claimNext({
        jobId: "job-1",
        now,
        leaseToken: "lease-b",
        leaseExpiresAt: new Date("2026-08-11T20:01:30.000Z"),
      }),
    ]);
    expect(claims.filter(Boolean)).toHaveLength(1);

    const circuit = new PostgresProviderCircuitBreaker(pool);
    const key = "ea-clubs:/clubs/info";
    await circuit.recordTransientFailure({ key, now, failureThreshold: 1, cooldownMs: 1_000 });
    const first = await circuit.beforeRequest({
      key,
      now: new Date("2026-08-11T20:00:01.000Z"),
      probeLeaseToken: "probe-a",
      probeLeaseExpiresAt: new Date("2026-08-11T20:00:02.000Z"),
    });
    const second = await circuit.beforeRequest({
      key,
      now: new Date("2026-08-11T20:00:02.000Z"),
      probeLeaseToken: "probe-b",
      probeLeaseExpiresAt: new Date("2026-08-11T20:00:03.000Z"),
    });
    if (!first.allowed || first.state !== "half_open") throw new TypeError("missing probe-a");
    if (!second.allowed || second.state !== "half_open") throw new TypeError("missing probe-b");
    await circuit.recordTransientFailure({
      key,
      now: new Date("2026-08-11T20:00:02.100Z"),
      failureThreshold: 1,
      cooldownMs: 60_000,
      probeLeaseToken: second.probeLeaseToken,
    });
    await circuit.recordSuccess({
      key,
      now: new Date("2026-08-11T20:00:02.200Z"),
      probeLeaseToken: first.probeLeaseToken,
    });
    await expect(
      circuit.getProviderState("ea-clubs", new Date("2026-08-11T20:00:03.000Z")),
    ).resolves.toBe("open");
  });
});

function healthEvent(outcome: ProviderHealthOutcome, occurredAt: Date): ProviderHealthEvent {
  return {
    id: randomUUID(),
    providerKey: "ea-clubs",
    operation: "/clubs/info",
    outcome,
    latencyMs: 100,
    occurredAt,
    requestId: null,
    jobId: null,
  };
}

function queuedJob(): QueuedProviderSyncJob {
  const now = new Date("2026-08-11T20:00:00.000Z");
  return {
    id: "job-1",
    organizationId: "org-1",
    providerKey: "ea-clubs",
    kind: "recent-matches",
    sync: {
      externalClubId: "10754",
      platform: "common-gen5",
      gameEdition: "fc26",
      matchType: "friendlyMatch",
      maxResultCount: 10,
    },
    dedupeKey: "dedupe",
    requestId: "81d89ee9-f42c-42f6-aad2-bc7136d326e9",
    status: "queued",
    attempt: 0,
    maxAttempts: 4,
    availableAt: now,
    createdAt: now,
    updatedAt: now,
  };
}
