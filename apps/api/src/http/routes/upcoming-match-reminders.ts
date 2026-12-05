import { runUpcomingMatchRemindersResponseSchema } from "@futrob/api-contracts";
import type { Hono } from "hono";
import type { AppDeps } from "@/app.ts";
import { failureToHttp } from "@/http/errors.ts";
import { createInternalOpenApiRouter } from "@/http/openapi/router.ts";
import { runUpcomingMatchRemindersRoute } from "@/http/openapi/routes/notifications.ts";
import { jsonResponse } from "@/utils/http-response.ts";

/** Service-only reminder runner woken by the web Worker Cron. */
export function registerUpcomingMatchReminderRoutes(app: Hono, deps: AppDeps): void {
  const internal = createInternalOpenApiRouter(deps.internalJobSecret);
  internal.openapi(runUpcomingMatchRemindersRoute, async () => {
    const result = await deps.modules.runUpcomingMatchReminders.execute();
    return result.isOk()
      ? jsonResponse(runUpcomingMatchRemindersResponseSchema.parse(result.value))
      : failureToHttp(result.error);
  });
  app.route("/", internal);
}
