import { runExternalClubCrestChecksResponseSchema } from "@futrob/api-contracts";
import type { Hono } from "hono";
import type { AppDeps } from "@/app.ts";
import { createInternalOpenApiRouter } from "@/http/openapi/router.ts";
import { runExternalClubCrestChecksRoute } from "@/http/openapi/routes/teams.ts";
import { jsonResponse } from "@/utils/http-response.ts";

/** Cron backfill and retry of provider-verified club crests (#399, ADR-0024). */
export function registerExternalClubCrestRoutes(app: Hono, deps: AppDeps): void {
  const internal = createInternalOpenApiRouter(deps.internalJobSecret);
  internal.openapi(runExternalClubCrestChecksRoute, async () => {
    const summary = await deps.modules.gameData.verifyTeamExternalClubCrest.verifyDue();
    return jsonResponse(runExternalClubCrestChecksResponseSchema.parse(summary));
  });
  app.route("/", internal);
}
