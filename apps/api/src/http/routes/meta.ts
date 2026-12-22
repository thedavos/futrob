import type { Hono } from "hono";
import { performanceDiagnosticsResponseSchema, pingResponseSchema } from "@futrob/api-contracts";
import type { AppDeps } from "@/app.ts";
import { createInternalOpenApiRouter, createOpenApiRouter } from "@/http/openapi/router.ts";
import {
  getPerformanceDiagnosticsRoute,
  metaHealthRoute,
  metaPingRoute,
} from "@/http/openapi/routes/meta.ts";
import type { PerformanceRegistry } from "@/observability/performance/performance-registry.ts";
import { jsonResponse } from "@/utils/http-response.ts";

export function registerMetaRoutes(app: Hono, deps: AppDeps): void {
  const router = createOpenApiRouter();

  router.openapi(metaPingRoute, () => {
    const body = pingResponseSchema.parse({
      ok: true,
      service: "futrob",
      apiVersion: "v1",
    });
    return jsonResponse(body);
  });

  router.openapi(metaHealthRoute, async () => {
    const db = await deps.checkDbHealth();
    return jsonResponse({
      ok: db !== "error",
      service: "futrob",
      apiVersion: "v1",
      db,
    });
  });

  app.route("/", router);
}

/** Internal only: anonymous callers, users and the web BFF never see these counters. */
export function registerPerformanceDiagnosticsRoutes(
  app: Hono,
  deps: Pick<AppDeps, "internalJobSecret">,
  registry: PerformanceRegistry,
): void {
  const internal = createInternalOpenApiRouter(deps.internalJobSecret);
  internal.openapi(getPerformanceDiagnosticsRoute, () => {
    const { startedAt, observedAt, ...counters } = registry.snapshot();
    return jsonResponse(
      performanceDiagnosticsResponseSchema.parse({
        ...counters,
        startedAt: startedAt.toISOString(),
        observedAt: observedAt.toISOString(),
      }),
    );
  });
  app.route("/", internal);
}
