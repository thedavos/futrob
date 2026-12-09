import { z } from "zod";
import type { ClientBase, Pool, QueryConfig } from "pg";
import {
  decideRateLimit,
  rateLimitWindow,
  type RateLimitAttempt,
  type RateLimitDecision,
  type RateLimiter,
  type RateLimitPolicies,
} from "./rate-limit-policies.ts";
import { fingerprintRateLimitSubject } from "./rate-limit-fingerprint.ts";

export interface PostgresQueryResult {
  readonly rows: readonly unknown[];
}

export type PostgresQueryOptions = Readonly<{
  /** Client-side wait for the reply; on expiry the query rejects without a SQLSTATE. */
  timeoutMs?: number;
}>;

export interface PostgresQueryable {
  query(
    text: string,
    values?: readonly unknown[],
    options?: PostgresQueryOptions,
  ): Promise<PostgresQueryResult>;
}

/**
 * Adapts a pg client, passing the per-query timeout as pg's `query_timeout`. pg reads it
 * from the query config at runtime (`Client.query`); `@types/pg` only types it on the
 * client config.
 */
export function postgresQueryable(client: Pick<ClientBase, "query">): PostgresQueryable {
  return {
    query: (text, values, options) => {
      const config: QueryConfig & { query_timeout?: number } = {
        text,
        values: values ? [...values] : [],
        query_timeout: options?.timeoutMs,
      };
      return client.query(config);
    },
  };
}

/** Runs `run` on one connection and always releases it. */
export type WithPostgres = <T>(run: (client: PostgresQueryable) => Promise<T>) => Promise<T>;

/**
 * Checks out one pooled connection per check. After a Postgres error (lock or statement
 * timeout) the statement was rolled back and the connection goes back to the pool; any
 * other failure (a lost connection, a reply that never came) destroys it, in case the
 * statement is still running.
 */
export function withPoolConnection(pool: Pool): WithPostgres {
  return async (run) => {
    const client = await pool.connect();
    try {
      const result = await run(postgresQueryable(client));
      client.release();
      return result;
    } catch (error) {
      if (postgresErrorSchema.safeParse(error).success) client.release();
      else client.release(error instanceof Error ? error : true);
      throw error;
    }
  };
}

/** An error the server answered with a SQLSTATE: the connection itself still works. */
const postgresErrorSchema = z.object({ code: z.string().regex(/^[0-9A-Z]{5}$/) });

/**
 * Whole budget of one check, from asking for a connection to the reply of its single
 * statement, under the web BFF's 4 s timeout. The row-lock wait is bounded by the
 * rate-limit pool's `lock_timeout`, set when each connection opens.
 */
export const RATE_LIMIT_CHECK_BUDGET_MS = 2_500;

/**
 * Increments every subject of one attempt in one statement, so a check costs one round
 * trip and both counters commit together. `WITH ORDINALITY … ORDER BY` inserts the rows in
 * the order given (actor, then IP), so concurrent checks lock shared rows in the same order
 * and never deadlock. Expired windows are purged by `PostgresRateLimitWindowPurge`.
 */
const INCREMENT_WINDOWS_SQL = `
INSERT INTO app_rate_limit_windows (
  policy,
  subject_kind,
  subject_fingerprint,
  window_started_at,
  request_count
)
SELECT $1, subject.kind, subject.fingerprint, $2, 1
FROM unnest($3::text[], $4::text[]) WITH ORDINALITY AS subject(kind, fingerprint, position)
ORDER BY subject.position
ON CONFLICT (policy, subject_kind, subject_fingerprint, window_started_at)
DO UPDATE SET request_count = app_rate_limit_windows.request_count + 1
RETURNING subject_kind, request_count
`;

const counterRowSchema = z.object({
  subject_kind: z.enum(["actor", "ip"]),
  request_count: z.number().int().min(1),
});

export class PostgresRateLimiter implements RateLimiter {
  private readonly withPostgres: WithPostgres;
  private readonly fingerprintSecret: string;
  private readonly policies: RateLimitPolicies;
  private readonly budgetMs: number;
  private readonly elapsedMs: () => number;

  constructor(
    input: Readonly<{
      withPostgres: WithPostgres;
      fingerprintSecret: string;
      policies: RateLimitPolicies;
      budgetMs?: number;
      /** Monotonic milliseconds; only differences are used. */
      monotonicNow?: () => number;
    }>,
  ) {
    this.withPostgres = input.withPostgres;
    this.fingerprintSecret = input.fingerprintSecret;
    this.policies = input.policies;
    this.budgetMs = input.budgetMs ?? RATE_LIMIT_CHECK_BUDGET_MS;
    this.elapsedMs = input.monotonicNow ?? (() => performance.now());
  }

  /**
   * If the reply does not arrive within the budget its outcome is unknown: the counters
   * may have been incremented. The check still fails closed (503).
   */
  async check(attempt: RateLimitAttempt): Promise<RateLimitDecision> {
    if (!/^[a-f0-9]{64}$/.test(attempt.ipFingerprint)) {
      throw new Error("Rate-limit IP fingerprint must be a SHA-256 hex digest");
    }
    const config = this.policies[attempt.policy];
    const window = rateLimitWindow(config, attempt.nowMs);
    const subjects: { kind: "actor" | "ip"; fingerprint: string }[] = [];
    if (attempt.actorId !== null) {
      subjects.push({
        kind: "actor",
        fingerprint: await fingerprintRateLimitSubject(
          this.fingerprintSecret,
          "actor",
          attempt.actorId,
        ),
      });
    }
    subjects.push({ kind: "ip", fingerprint: attempt.ipFingerprint });

    const deadline = this.elapsedMs() + this.budgetMs;
    const result = await this.withPostgres((client) => {
      const timeoutMs = Math.ceil(deadline - this.elapsedMs());
      if (timeoutMs <= 0) throw new Error("Rate-limit check ran out of time");
      return client.query(
        INCREMENT_WINDOWS_SQL,
        [
          attempt.policy,
          window.windowStartedAt,
          subjects.map((subject) => subject.kind),
          subjects.map((subject) => subject.fingerprint),
        ],
        { timeoutMs },
      );
    });
    const counts = readCounts(result, subjects.length);

    return decideRateLimit({
      config,
      window,
      nowMs: attempt.nowMs,
      actorCount: counts.actor ?? 0,
      ipCount: counts.ip ?? 0,
    });
  }
}

function readCounts(
  result: PostgresQueryResult,
  expectedRows: number,
): Partial<Record<"actor" | "ip", number>> {
  const parsed = z.array(counterRowSchema).length(expectedRows).safeParse(result.rows);
  if (!parsed.success || !parsed.data.some((row) => row.subject_kind === "ip")) {
    throw new Error("Rate-limit counter did not return a valid count");
  }
  return Object.fromEntries(parsed.data.map((row) => [row.subject_kind, row.request_count]));
}
