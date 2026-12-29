import { createMiddleware } from "hono/factory";
import { matchedRoutes } from "hono/route";
import type { PerformanceRegistry } from "@/observability/performance/performance-registry.ts";
import {
  currentRequestPerformance,
  runWithRequestPerformance,
} from "@/observability/performance/request-performance.ts";

const UNMATCHED_ROUTE = "unmatched";

export interface PerformanceMiddlewareOptions {
  readonly registry: PerformanceRegistry;
  /** Adds `Server-Timing` to responses. Development, or staging behind an explicit flag. */
  readonly serverTiming: boolean;
  /** Monotonic milliseconds; only differences are used. */
  readonly monotonicNow?: () => number;
}

/** Records latency, statements and pool wait per route template. */
export function createPerformanceMiddleware(options: PerformanceMiddlewareOptions) {
  const now = options.monotonicNow ?? (() => performance.now());
  return createMiddleware(async (c, next) => {
    // The first handler that matches answers; middleware is registered for `ALL` methods.
    const route =
      matchedRoutes(c).find((candidate) => candidate.method !== "ALL")?.path ?? UNMATCHED_ROUTE;
    return runWithRequestPerformance(route, async () => {
      const startedAt = now();
      await next();
      const durationMs = now() - startedAt;
      const spent = currentRequestPerformance();
      const queries = spent?.queries ?? 0;
      const poolWaitMs = spent?.poolWaitMs ?? 0;
      options.registry.recordRequest({
        method: c.req.method,
        route,
        status: c.res.status,
        durationMs,
        queries,
        poolWaitMs,
      });
      if (options.serverTiming && !spent?.concealPublicDiagnostics) {
        c.header(
          "Server-Timing",
          [
            `total;dur=${durationMs.toFixed(1)}`,
            `db;dur=${(spent?.dbMs ?? 0).toFixed(1)};desc="${queries} queries"`,
            `pool;dur=${poolWaitMs.toFixed(1)}`,
          ].join(", "),
        );
      }
    });
  });
}
