import { z } from "zod";

const countSchema = z.number().int().nonnegative();

/** Nearest-rank percentiles over the newest samples of one series. */
const sampleSummarySchema = z.object({
  p50: z.number().nonnegative(),
  p95: z.number().nonnegative(),
  max: z.number().nonnegative(),
});

/**
 * Counters of the one API process that answered; each replica has its own and a restart
 * empties them. Routes are templates and statements are operation names (`select teams`):
 * no SQL, parameters, requested paths or actors.
 */
export const performanceDiagnosticsResponseSchema = z.object({
  startedAt: z.iso.datetime(),
  observedAt: z.iso.datetime(),
  slowQueryThresholdMs: z.number().positive(),
  /** Empty without `DATABASE_URL`. */
  pools: z.array(
    z.object({
      name: z.enum(["product", "rate_limit"]),
      max: countSchema,
      totalCount: countSchema,
      idleCount: countSchema,
      /** Requests waiting for a connection right now. */
      waitingCount: countSchema,
      acquisitions: countSchema,
      failedAcquisitions: countSchema,
      waitMs: sampleSummarySchema,
    }),
  ),
  /** Slowest p95 first. */
  routes: z.array(
    z.object({
      method: z.string(),
      route: z.string(),
      requests: countSchema,
      serverErrors: countSchema,
      /** Requests the summaries describe: the newest ones, up to a fixed window. */
      samples: countSchema,
      durationMs: sampleSummarySchema,
      queries: sampleSummarySchema,
      poolWaitMs: sampleSummarySchema,
    }),
  ),
  slowQueries: z.array(
    z.object({
      pool: z.enum(["product", "rate_limit"]),
      operation: z.string(),
      count: countSchema,
      maxMs: z.number().nonnegative(),
    }),
  ),
});
export type PerformanceDiagnosticsResponse = z.infer<typeof performanceDiagnosticsResponseSchema>;
