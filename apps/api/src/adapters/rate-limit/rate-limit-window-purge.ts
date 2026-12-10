import { z } from "zod";
import { longestRateLimitWindowMs, type RateLimitPolicies } from "./rate-limit-policies.ts";
import type { WithPostgres } from "./postgres-rate-limiter.ts";

/** Rows one purge statement deletes at most, so it holds few row locks and stays short. */
export const RATE_LIMIT_PURGE_BATCH_SIZE = 500;

/** Statements one run sends at most; whatever is left goes on the next run. */
export const RATE_LIMIT_PURGE_MAX_BATCHES = 20;

/** How often the API purges expired windows, whatever the traffic. */
export const RATE_LIMIT_PURGE_INTERVAL_MS = 60_000;

/**
 * Client-side wait for one batch's reply, above the pool's server-side statement timeout.
 * A reply that never arrives fails the run and destroys its connection, so the next run
 * and the shutdown do not wait on it.
 */
export const RATE_LIMIT_PURGE_BATCH_TIMEOUT_MS = 2_000;

/**
 * Deletes one bounded batch of windows that started before the cutoff. `SKIP LOCKED`
 * leaves rows a check or another API instance holds, so the purge never waits on them or
 * deadlocks with them; those rows go on a later run.
 */
const PURGE_EXPIRED_WINDOWS_SQL = `
WITH expired AS (
  SELECT policy, subject_kind, subject_fingerprint, window_started_at
  FROM app_rate_limit_windows
  WHERE window_started_at < $1
  LIMIT $2
  FOR UPDATE SKIP LOCKED
)
DELETE FROM app_rate_limit_windows AS window_row
USING expired
WHERE window_row.policy = expired.policy
  AND window_row.subject_kind = expired.subject_kind
  AND window_row.subject_fingerprint = expired.subject_fingerprint
  AND window_row.window_started_at = expired.window_started_at
RETURNING 1 AS deleted
`;

const deletedRowSchema = z.object({ deleted: z.literal(1) });

/**
 * Removes counter windows older than the longest policy window (ADR-0034). Runs on a
 * timer, outside the checks, so a check costs one statement and the purge cadence does
 * not depend on traffic.
 */
export class PostgresRateLimitWindowPurge {
  private readonly withPostgres: WithPostgres;
  private readonly retentionMs: number;
  private readonly batchSize: number;
  private readonly maxBatches: number;
  private readonly batchTimeoutMs: number;

  constructor(
    input: Readonly<{
      withPostgres: WithPostgres;
      policies: RateLimitPolicies;
      batchSize?: number;
      maxBatches?: number;
      batchTimeoutMs?: number;
    }>,
  ) {
    this.withPostgres = input.withPostgres;
    this.retentionMs = longestRateLimitWindowMs(input.policies);
    this.batchSize = input.batchSize ?? RATE_LIMIT_PURGE_BATCH_SIZE;
    this.maxBatches = input.maxBatches ?? RATE_LIMIT_PURGE_MAX_BATCHES;
    this.batchTimeoutMs = input.batchTimeoutMs ?? RATE_LIMIT_PURGE_BATCH_TIMEOUT_MS;
  }

  /** Purges in batches until one comes back short or the run's batch budget is spent. */
  async run(nowMs: number): Promise<{ readonly deleted: number }> {
    const cutoff = nowMs - this.retentionMs;
    let deleted = 0;
    for (let batch = 0; batch < this.maxBatches; batch += 1) {
      const result = await this.withPostgres((client) =>
        client.query(PURGE_EXPIRED_WINDOWS_SQL, [cutoff, this.batchSize], {
          timeoutMs: this.batchTimeoutMs,
        }),
      );
      const rows = z.array(deletedRowSchema).parse(result.rows).length;
      deleted += rows;
      if (rows < this.batchSize) break;
    }
    return { deleted };
  }
}

/** A running purge timer; `stop` waits for a run in progress. */
export interface RateLimitPurgeSchedule {
  stop(): Promise<void>;
}

/**
 * Runs the purge every `intervalMs` until stopped. A run still in progress skips the next
 * tick instead of overlapping it. The timer does not keep the process alive.
 */
export function scheduleRateLimitWindowPurge(
  input: Readonly<{
    purge: Pick<PostgresRateLimitWindowPurge, "run">;
    nowMs: () => number;
    onError: (error: Error) => void;
    intervalMs?: number;
  }>,
): RateLimitPurgeSchedule {
  let running: Promise<void> | null = null;
  const tick = () => {
    if (running) return;
    running = input.purge
      .run(input.nowMs())
      .then(() => undefined, input.onError)
      .finally(() => {
        running = null;
      });
  };
  const timer = setInterval(tick, input.intervalMs ?? RATE_LIMIT_PURGE_INTERVAL_MS);
  timer.unref();
  return {
    async stop() {
      clearInterval(timer);
      await running;
    },
  };
}
