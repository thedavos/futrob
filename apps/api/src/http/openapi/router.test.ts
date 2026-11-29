import { asActorId } from "@futrob/shared-kernel";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vite-plus/test";
import { z } from "zod";
import { defineRoute } from "@/http/openapi/define-route.ts";
import {
  createBffOpenApiRouter,
  createOpenApiRouter,
  createServiceOpenApiRouter,
} from "@/http/openapi/router.ts";
import { jsonResponse } from "@/utils/http-response.ts";

const echoBody = z.object({ name: z.string().min(1) });
const echoResponse = z.object({ name: z.string() });

const echoRoute = defineRoute({
  method: "post",
  path: "/probe",
  operationId: "probeOpenApiValidation",
  tags: ["meta"],
  summary: "Isolated OpenAPIHono validation probe",
  public: true,
  body: echoBody,
  success: { status: 200, description: "Echo", schema: echoResponse },
  errors: [400],
});

describe("createOpenApiRouter defaultHook", () => {
  it("returns the ApiError validation envelope for a Zod-invalid body", async () => {
    const app = createOpenApiRouter();
    app.openapi(echoRoute, (c) => jsonResponse(c.req.valid("json")));

    const response = await app.request("/probe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      code: "api.validation_error",
      messageKey: "errors.api.validation_error",
      details: { issues: expect.any(Array) },
    });
  });

  it("passes a valid body through to the handler", async () => {
    const app = createOpenApiRouter();
    app.openapi(echoRoute, (c) => jsonResponse(c.req.valid("json")));

    const response = await app.request("/probe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "liga" }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ name: "liga" });
  });
});

describe("route-scoped auth middleware", () => {
  const mineRoute = defineRoute({
    method: "get",
    path: "/items/mine",
    operationId: "getMyItemsProbe",
    tags: ["meta"],
    summary: "Literal GET probe",
    success: { status: 200, description: "ok", schema: z.object({ actorId: z.string() }) },
    errors: [401],
  });

  const byIdRoute = defineRoute({
    method: "get",
    path: "/items/{itemId}",
    operationId: "getItemByIdProbe",
    tags: ["meta"],
    summary: "Param GET probe",
    params: z.object({ itemId: z.string() }),
    success: { status: 200, description: "ok", schema: z.object({ id: z.string() }) },
    errors: [401],
  });

  const bffGetRoute = defineRoute({
    method: "get",
    path: "/internal/items/public",
    operationId: "getBffItemsProbe",
    tags: ["meta"],
    summary: "BFF GET probe",
    success: { status: 200, description: "ok", schema: z.object({ ok: z.boolean() }) },
    errors: [401],
  });

  it("enforces auth on HEAD requests for both service GET and BFF GET routes", async () => {
    const app = new Hono();
    const bff = createBffOpenApiRouter({
      internalJobSecret: "job-secret",
      bffServiceSecret: "bff-secret",
    });
    bff.openapi(bffGetRoute, () => jsonResponse({ ok: true }));
    app.route("/", bff);

    const secured = createServiceOpenApiRouter({
      internalJobSecret: "job-secret",
      bffServiceSecret: "bff-secret",
    });
    secured.openapi(mineRoute, (c) => jsonResponse({ actorId: c.get("actorId") }));
    app.route("/", secured);

    expect((await app.request("/items/mine", { method: "HEAD" })).status).toBe(401);
    expect(
      (
        await app.request("/items/mine", {
          method: "HEAD",
          headers: { Authorization: "Bearer bff-secret", "X-Futrob-Actor-Id": "actor-1" },
        })
      ).status,
    ).toBe(200);

    expect((await app.request("/internal/items/public", { method: "HEAD" })).status).toBe(401);
    expect(
      (
        await app.request("/internal/items/public", {
          method: "HEAD",
          headers: { Authorization: "Bearer bff-secret" },
        })
      ).status,
    ).toBe(200);
  });

  it("verifies a direct Bearer token only once when literal and param GET paths overlap", async () => {
    const verifyBearerSession = vi.fn(async () => asActorId("actor-mobile"));
    const secured = createServiceOpenApiRouter({
      internalJobSecret: "job-secret",
      bffServiceSecret: "bff-secret",
      verifyBearerSession,
    });
    secured.openapi(mineRoute, (c) => jsonResponse({ actorId: c.get("actorId") }));
    secured.openapi(byIdRoute, (c) => jsonResponse({ id: c.req.valid("param").itemId }));

    const response = await secured.request("/items/mine", {
      headers: { Authorization: "Bearer mobile-session-token" },
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ actorId: "actor-mobile" });
    expect(verifyBearerSession).toHaveBeenCalledOnce();
  });
});
