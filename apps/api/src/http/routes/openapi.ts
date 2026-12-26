import type { Hono } from "hono";
import { createOpenApiRouter } from "@/http/openapi/router.ts";
import { getOpenApiJsonRoute, getOpenApiYamlRoute } from "@/http/openapi/routes/meta.ts";
import { textResponse } from "@/utils/http-response.ts";

/** Loaded on first request: importing the 1.9 MB document at boot costs tens of MB of memory. */
const loadOpenApiDocument = () => import("@futrob/api-contracts/openapi");

export function registerOpenApiRoutes(app: Hono): void {
  const router = createOpenApiRouter();

  router.openapi(getOpenApiJsonRoute, async () => {
    const { getOpenApiJsonText } = await loadOpenApiDocument();
    return textResponse(getOpenApiJsonText(), "application/json; charset=utf-8");
  });

  router.openapi(getOpenApiYamlRoute, async () => {
    const { getOpenApiYamlText } = await loadOpenApiDocument();
    return textResponse(getOpenApiYamlText(), "application/yaml; charset=utf-8");
  });

  app.route("/", router);
}
