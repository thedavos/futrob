import type { ClockPort } from "@futrob/shared-kernel";

/** Statements slower than this are logged and counted by operation name. */
export const SLOW_QUERY_THRESHOLD_MS = 100;

/** Newest requests kept per route; p95 describes these, not the whole process lifetime. */
const SAMPLES_PER_SERIES = 256;
/** Route templates and operation names are finite; the caps only bound a mistake. */
const MAX_ROUTES = 500;
const MAX_SLOW_OPERATIONS = 200;

export type InstrumentedPoolName = "product" | "rate_limit";

export interface PoolCounters {
  readonly totalCount: number;
  readonly idleCount: number;
  readonly waitingCount: number;
}

export interface SampleSummary {
  readonly p50: number;
  readonly p95: number;
  readonly max: number;
}

/** The newest `SAMPLES_PER_SERIES` values, overwritten in place. */
class SampleWindow {
  private readonly values: number[] = [];
  private next = 0;

  add(value: number): void {
    this.values[this.next] = value;
    this.next = (this.next + 1) % SAMPLES_PER_SERIES;
  }

  get size(): number {
    return this.values.length;
  }

  summary(): SampleSummary {
    const sorted = [...this.values].sort((left, right) => left - right);
    // Nearest rank: the smallest value at or above the requested share of the samples.
    const rank = (share: number) => round(sorted[Math.ceil(sorted.length * share) - 1] ?? 0);
    return { p50: rank(0.5), p95: rank(0.95), max: rank(1) };
  }
}

const round = (value: number) => Math.round(value * 10) / 10;

export interface RequestPerformanceSample {
  readonly method: string;
  /** Route template (`/api/v1/public/…/:competitionKey`), never the requested path. */
  readonly route: string;
  readonly status: number;
  readonly durationMs: number;
  readonly queries: number;
  readonly poolWaitMs: number;
}

interface RouteSeries {
  readonly method: string;
  readonly route: string;
  requests: number;
  serverErrors: number;
  readonly durationMs: SampleWindow;
  readonly queries: SampleWindow;
  readonly poolWaitMs: SampleWindow;
}

interface PoolSeries {
  readonly counters: PoolCounters;
  readonly max: number;
  acquisitions: number;
  failedAcquisitions: number;
  readonly waitMs: SampleWindow;
}

interface SlowOperation {
  readonly pool: InstrumentedPoolName;
  readonly operation: string;
  count: number;
  maxMs: number;
}

/**
 * In-memory performance counters of this process: latency, statements and pool wait per route,
 * pool usage, and slow statements by operation name. Nothing here holds SQL, parameters, paths
 * with ids or actors. Each API replica has its own, and a restart empties it.
 */
export class PerformanceRegistry {
  private readonly startedAt: Date;
  private readonly routes = new Map<string, RouteSeries>();
  private readonly pools = new Map<InstrumentedPoolName, PoolSeries>();
  private readonly slowOperations = new Map<string, SlowOperation>();

  constructor(private readonly clock: ClockPort) {
    this.startedAt = clock.now();
  }

  recordRequest(sample: RequestPerformanceSample): void {
    const key = `${sample.method} ${sample.route}`;
    let series = this.routes.get(key);
    if (!series) {
      if (this.routes.size >= MAX_ROUTES) return;
      series = {
        method: sample.method,
        route: sample.route,
        requests: 0,
        serverErrors: 0,
        durationMs: new SampleWindow(),
        queries: new SampleWindow(),
        poolWaitMs: new SampleWindow(),
      };
      this.routes.set(key, series);
    }
    series.requests += 1;
    if (sample.status >= 500) series.serverErrors += 1;
    series.durationMs.add(sample.durationMs);
    series.queries.add(sample.queries);
    series.poolWaitMs.add(sample.poolWaitMs);
  }

  registerPool(name: InstrumentedPoolName, counters: PoolCounters, max: number): void {
    this.pools.set(name, {
      counters,
      max,
      acquisitions: 0,
      failedAcquisitions: 0,
      waitMs: new SampleWindow(),
    });
  }

  recordAcquisition(name: InstrumentedPoolName, waitMs: number, failed: boolean): void {
    const pool = this.pools.get(name);
    if (!pool) return;
    pool.acquisitions += 1;
    if (failed) pool.failedAcquisitions += 1;
    pool.waitMs.add(waitMs);
  }

  recordSlowQuery(pool: InstrumentedPoolName, operation: string, durationMs: number): void {
    const key = `${pool} ${operation}`;
    const known = this.slowOperations.get(key);
    if (known) {
      known.count += 1;
      known.maxMs = Math.max(known.maxMs, durationMs);
      return;
    }
    if (this.slowOperations.size >= MAX_SLOW_OPERATIONS) return;
    this.slowOperations.set(key, { pool, operation, count: 1, maxMs: durationMs });
  }

  /** Slowest routes and operations first. */
  snapshot() {
    return {
      startedAt: this.startedAt,
      observedAt: this.clock.now(),
      slowQueryThresholdMs: SLOW_QUERY_THRESHOLD_MS,
      pools: [...this.pools].map(([name, pool]) => ({
        name,
        max: pool.max,
        totalCount: pool.counters.totalCount,
        idleCount: pool.counters.idleCount,
        waitingCount: pool.counters.waitingCount,
        acquisitions: pool.acquisitions,
        failedAcquisitions: pool.failedAcquisitions,
        waitMs: pool.waitMs.summary(),
      })),
      routes: [...this.routes.values()]
        .map((series) => ({
          method: series.method,
          route: series.route,
          requests: series.requests,
          serverErrors: series.serverErrors,
          samples: series.durationMs.size,
          durationMs: series.durationMs.summary(),
          queries: series.queries.summary(),
          poolWaitMs: series.poolWaitMs.summary(),
        }))
        .sort((left, right) => right.durationMs.p95 - left.durationMs.p95),
      slowQueries: [...this.slowOperations.values()]
        .map((item) => ({ ...item, maxMs: round(item.maxMs) }))
        .sort((left, right) => right.maxMs - left.maxMs),
    };
  }
}
