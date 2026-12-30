import { createMiddleware } from "hono/factory";
import { REQUEST_ID_HEADER } from "@futrob/api-contracts";
import {
  createRequestCorrelation,
  logCorrelatedInfo,
  runWithRequestCorrelation,
  type CorrelationLogger,
} from "@/context/request-correlation.ts";
import { currentRequestPerformance } from "@/observability/performance/request-performance.ts";

/**
 * Cron calls repeated every few minutes, usually with nothing due. The list is exact, not
 * an `/internal/` prefix: `run-next`, `sync-jobs/:id/run` and account deletion stay logged because
 * operators read those lines as evidence.
 */
const QUIET_CRON_PATHS: ReadonlySet<string> = new Set([
  "/v1/internal/notifications/email-dispatch/run",
  "/v1/internal/notifications/upcoming-matches/run",
  "/v1/internal/results/candidate-recalculation/run",
  "/v1/internal/results/confirmation-expiry/run",
  "/v1/internal/game-data/sync-jobs/enqueue-due",
  "/v1/internal/scheduling/reschedule-expiry/run",
  "/v1/internal/teams/external-club-crests/run",
]);
const SLOW_CRON_MS = 1_000;

/** A quick, successful cron call. Failed or slow ones are still logged. */
function isQuietCronCall(method: string, path: string, status: number, durationMs: number) {
  return (
    method === "POST" && status < 400 && durationMs < SLOW_CRON_MS && QUIET_CRON_PATHS.has(path)
  );
}

export function createRequestCorrelationMiddleware(logger: CorrelationLogger) {
  return createMiddleware(async (c, next) => {
    const correlation = createRequestCorrelation(c.req.header(REQUEST_ID_HEADER));
    return runWithRequestCorrelation(correlation, logger, async () => {
      const startedAt = performance.now();
      c.header(REQUEST_ID_HEADER, correlation.requestId);
      try {
        await next();
      } finally {
        const durationMs = performance.now() - startedAt;
        if (!isQuietCronCall(c.req.method, c.req.path, c.res.status, durationMs)) {
          const spent = currentRequestPerformance();
          logCorrelatedInfo("http.request.completed", {
            method: c.req.method,
            path: spent?.concealPublicDiagnostics ? spent.route : c.req.path,
            status: c.res.status,
            durationMs: Math.round(durationMs),
            ...(spent && {
              route: spent.route,
              queries: spent.queries,
              dbMs: Math.round(spent.dbMs),
              poolWaitMs: Math.round(spent.poolWaitMs),
            }),
          });
        }
      }
    });
  });
}
