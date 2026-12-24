import {
  InMemoryProviderMatchRepository,
  InMemoryRawObservationRepository,
} from "@/adapters/game-data/persistence/in-memory.repository.ts";
import {
  InMemoryManualMatchCaptureRepository,
  PostgresManualMatchCaptureRepository,
} from "@/adapters/game-data/manual/manual-match-capture.repositories.ts";
import { PostgresProviderMatchRepository } from "@/adapters/game-data/persistence/postgres.repository.ts";
import { PostgresRawObservationRepository } from "@/adapters/game-data/persistence/postgres-raw-observation.repository.ts";
import { InMemoryProviderSyncJobRepository } from "@/adapters/game-data/jobs/in-memory-provider-sync-job.repository.ts";
import { PostgresProviderSyncJobRepository } from "@/adapters/game-data/jobs/postgres-provider-sync-job.repository.ts";
import { InMemoryProviderCircuitBreaker } from "@/adapters/game-data/resilience/provider-circuit-breaker.ts";
import { PostgresProviderCircuitBreaker } from "@/adapters/game-data/resilience/postgres-provider-circuit-breaker.ts";
import {
  InMemoryProviderResponseCache,
  PostgresProviderResponseCache,
} from "@/adapters/game-data/resilience/provider-response-cache.ts";
import {
  InMemoryProviderHealthRepository,
  PostgresProviderHealthRepository,
} from "@/adapters/game-data/health/provider-health.repository.ts";
import { schedulePeriodicTask, type PeriodicTask } from "@/utils/periodic-task.ts";
import type { ProviderMatchRepository } from "@futrob/game-data";
import type { ClockPort } from "@futrob/shared-kernel";
import type { Pool } from "pg";

/** Picks Postgres-backed game-data persistence when a pool is provided; otherwise memory. */
export function createGameDataPersistence(
  pool: Pool | undefined,
  clock: ClockPort,
  providerMatchesOverride?: ProviderMatchRepository,
) {
  const providerMatches =
    providerMatchesOverride ??
    (pool ? new PostgresProviderMatchRepository(pool) : new InMemoryProviderMatchRepository());
  const manualCaptures = pool
    ? new PostgresManualMatchCaptureRepository(pool)
    : new InMemoryManualMatchCaptureRepository();
  const rawObservations = pool
    ? new PostgresRawObservationRepository(pool)
    : new InMemoryRawObservationRepository();
  const providerSyncJobs = pool
    ? new PostgresProviderSyncJobRepository(pool)
    : new InMemoryProviderSyncJobRepository();
  const providerCircuit = pool
    ? new PostgresProviderCircuitBreaker(pool)
    : new InMemoryProviderCircuitBreaker();
  const providerCache = pool
    ? new PostgresProviderResponseCache(pool)
    : new InMemoryProviderResponseCache();
  const providerHealth = pool
    ? new PostgresProviderHealthRepository(pool, providerCircuit, clock)
    : new InMemoryProviderHealthRepository(providerCircuit, clock);
  return {
    providerMatches,
    manualCaptures,
    rawObservations,
    providerSyncJobs,
    providerCircuit,
    providerCache,
    providerHealth,
  };
}

/** How often the API purges provider responses nothing can serve any more. */
export const PROVIDER_CACHE_PURGE_INTERVAL_MS = 60_000;
const PROVIDER_CACHE_PURGE_BATCH_SIZE = 500;
/** Statements of each kind one run sends at most; whatever is left goes on the next run. */
const PROVIDER_CACHE_PURGE_MAX_BATCHES = 20;

/**
 * Purges `provider_response_cache` on a timer: profile windows once they stop being fresh, every
 * other entry once it is past `stale_until`. `null` without Postgres.
 */
export function startProviderCachePurge(
  input: Readonly<{
    pool: Pool | undefined;
    clock: ClockPort;
    onError: (error: Error) => void;
    batchSize?: number;
    intervalMs?: number;
  }>,
): PeriodicTask | null {
  if (!input.pool) return null;
  const cache = new PostgresProviderResponseCache(input.pool);
  const batchSize = input.batchSize ?? PROVIDER_CACHE_PURGE_BATCH_SIZE;
  return schedulePeriodicTask({
    intervalMs: input.intervalMs ?? PROVIDER_CACHE_PURGE_INTERVAL_MS,
    onError: input.onError,
    async run(shouldStop) {
      const now = input.clock.now();
      const purges = [
        () => cache.purgeExpiredProfiles(now, batchSize),
        () => cache.purgeExpired({ now, batchSize }),
      ];
      for (const purge of purges) {
        for (let batch = 0; batch < PROVIDER_CACHE_PURGE_MAX_BATCHES && !shouldStop(); batch += 1) {
          if ((await purge()) < batchSize) break;
        }
      }
    },
  });
}
