import { gameDataProviderKeyQuerySchema } from "@futrob/api-contracts";
import { compareByTime } from "@futrob/shared-kernel";
import type {
  ProviderHealthEvent,
  ProviderHealthOutcome,
  ProviderHealthPort,
  ProviderHealthSnapshot,
  GameDataProviderKey,
} from "@futrob/game-data";
import type { Pool } from "pg";
import { z } from "zod";
import { pgTextSchema, pgTimestampSchema } from "@/adapters/persistence/pg-scalar.ts";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";
import type {
  ProviderCircuitBreaker,
  ProviderCircuitState,
} from "@/adapters/game-data/resilience/provider-circuit-breaker.ts";

const HEALTH_WINDOW_MS = 24 * 60 * 60 * 1_000;
const HEALTH_SAMPLE_LIMIT = 1_000;

const providerHealthOutcomeSchema = z.enum([
  "success",
  "timeout",
  "network",
  "rate_limited",
  "upstream_4xx",
  "upstream_5xx",
  "schema",
  "circuit_open",
  "circuit_half_open",
  "cache_hit",
  "cache_miss",
  "cache_stale",
]);

const providerHealthEventRowSchema = z.object({
  id: pgTextSchema,
  provider_key: gameDataProviderKeyQuerySchema,
  operation: pgTextSchema,
  outcome: providerHealthOutcomeSchema,
  latency_ms: z.coerce.number(),
  occurred_at: pgTimestampSchema,
  request_id: pgTextSchema.nullable(),
  job_id: pgTextSchema.nullable(),
});

const cacheCountsRowSchema = z.object({
  hits: z.coerce.number(),
  misses: z.coerce.number(),
  stale: z.coerce.number(),
});

const failureOutcomes = new Set<ProviderHealthOutcome>([
  "timeout",
  "network",
  "rate_limited",
  "upstream_4xx",
  "upstream_5xx",
  "schema",
  "circuit_open",
]);

const nonSampleOutcomes = new Set<ProviderHealthOutcome>([
  "cache_hit",
  "cache_miss",
  "cache_stale",
  "circuit_half_open",
]);

export class InMemoryProviderHealthRepository implements ProviderHealthPort {
  readonly events: ProviderHealthEvent[] = [];

  constructor(
    private readonly circuit?: ProviderCircuitBreaker,
    private readonly clock: { now(): Date } = { now: () => new Date() },
  ) {}

  record(event: ProviderHealthEvent): Promise<void> {
    this.events.push(event);
    return Promise.resolve();
  }

  async getSnapshot(providerKey: GameDataProviderKey): Promise<ProviderHealthSnapshot> {
    const now = this.clock.now();
    return snapshotFromEvents(providerKey, this.events, {
      now,
      circuitState: await this.circuit?.getProviderState(providerKey, now),
    });
  }
}

export class PostgresProviderHealthRepository implements ProviderHealthPort {
  constructor(
    private readonly pool: Pool,
    private readonly circuit: ProviderCircuitBreaker,
    private readonly clock: { now(): Date },
  ) {}

  async record(event: ProviderHealthEvent): Promise<void> {
    await getPgExecutor(this.pool).query(
      `INSERT INTO provider_health_events (
         id, provider_key, operation, outcome, latency_ms, occurred_at, request_id, job_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO NOTHING`,
      [
        event.id,
        event.providerKey,
        event.operation,
        event.outcome,
        event.latencyMs,
        event.occurredAt.toISOString(),
        event.requestId,
        event.jobId,
      ],
    );
  }

  async getSnapshot(providerKey: GameDataProviderKey): Promise<ProviderHealthSnapshot> {
    const now = this.clock.now();
    const windowStartedAt = new Date(now.getTime() - HEALTH_WINDOW_MS).toISOString();
    const executor = getPgExecutor(this.pool);
    const result = await executor.query(
      `SELECT id, provider_key, operation, outcome, latency_ms, occurred_at, request_id, job_id
       FROM provider_health_events
       WHERE provider_key = $1 AND occurred_at >= $2
         AND outcome NOT IN ('cache_hit', 'cache_miss', 'cache_stale', 'circuit_half_open')
       ORDER BY occurred_at DESC
       LIMIT $3`,
      [providerKey, windowStartedAt, HEALTH_SAMPLE_LIMIT],
    );
    // Counted apart so cache volume never displaces real calls from the capped sample.
    const cacheCounts = await executor.query(
      `SELECT count(*) FILTER (WHERE outcome = 'cache_hit') AS hits,
              count(*) FILTER (WHERE outcome = 'cache_miss') AS misses,
              count(*) FILTER (WHERE outcome = 'cache_stale') AS stale
       FROM provider_health_events
       WHERE provider_key = $1 AND occurred_at >= $2
         AND outcome IN ('cache_hit', 'cache_miss', 'cache_stale')`,
      [providerKey, windowStartedAt],
    );
    return snapshotFromEvents(
      providerKey,
      result.rows.map((row) => {
        const parsed = providerHealthEventRowSchema.parse(row);
        return {
          id: parsed.id,
          providerKey: parsed.provider_key,
          operation: parsed.operation,
          outcome: parsed.outcome,
          latencyMs: parsed.latency_ms,
          occurredAt: parsed.occurred_at,
          requestId: parsed.request_id,
          jobId: parsed.job_id,
        } satisfies ProviderHealthEvent;
      }),
      {
        now,
        circuitState: await this.circuit.getProviderState(providerKey, now),
        cache: cacheCountsRowSchema.parse(cacheCounts.rows[0]),
      },
    );
  }
}

export function snapshotFromEvents(
  providerKey: GameDataProviderKey,
  allEvents: readonly ProviderHealthEvent[],
  options: {
    readonly now?: Date;
    readonly circuitState?: ProviderCircuitState;
    /** Precomputed counts, for callers whose events leave cache lookups out. */
    readonly cache?: ProviderHealthSnapshot["cache"];
  } = {},
): ProviderHealthSnapshot {
  const providerEvents = allEvents.filter((event) => event.providerKey === providerKey);
  const now =
    options.now ??
    providerEvents.reduce(
      (latest, event) => (event.occurredAt > latest ? event.occurredAt : latest),
      new Date(0),
    );
  const windowStartedAt = new Date(now.getTime() - HEALTH_WINDOW_MS);
  const windowEvents = providerEvents.filter((event) => event.occurredAt >= windowStartedAt);
  const events = windowEvents
    .filter((event) => !nonSampleOutcomes.has(event.outcome))
    .slice()
    .sort(compareByTime((item) => item.occurredAt));
  const observedAt = now;
  const successes = events.filter((event) => event.outcome === "success");
  const failures = events.filter((event) => failureOutcomes.has(event.outcome));
  const latestSuccess = successes.at(-1)?.occurredAt ?? null;
  const latestFailure = failures.at(-1)?.occurredAt ?? null;
  const circuitState = options.circuitState ?? "closed";
  const unavailable = circuitState === "open";
  const degraded = Boolean(
    latestFailure && (!latestSuccess || latestFailure.getTime() > latestSuccess.getTime()),
  );
  const latencyEvents = events.filter(
    (event) => event.outcome === "success" || failureOutcomes.has(event.outcome),
  );
  const averageLatencyMs = latencyEvents.length
    ? Math.round(
        latencyEvents.reduce((total, event) => total + event.latencyMs, 0) / latencyEvents.length,
      )
    : null;

  return {
    providerKey,
    status: unavailable
      ? "unavailable"
      : circuitState === "half_open" || degraded
        ? "degraded"
        : events.length === 0
          ? "unknown"
          : "healthy",
    circuitState,
    observedAt,
    windowStartedAt,
    sampleSize: events.length,
    lastSuccessfulAt: latestSuccess,
    lastFailureAt: latestFailure,
    averageLatencyMs,
    successCount: successes.length,
    failureCount: failures.length,
    cache: options.cache ?? {
      hits: windowEvents.filter((event) => event.outcome === "cache_hit").length,
      misses: windowEvents.filter((event) => event.outcome === "cache_miss").length,
      stale: windowEvents.filter((event) => event.outcome === "cache_stale").length,
    },
  };
}
