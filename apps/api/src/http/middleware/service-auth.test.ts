import { asActorId } from "@futrob/shared-kernel";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vite-plus/test";
import {
  ACTOR_ID_HEADER,
  createInternalJobAuthMiddleware,
  createServiceAuthMiddleware,
  type ServiceAuthVariables,
} from "./service-auth.ts";

describe("createServiceAuthMiddleware", () => {
  function buildApp(secret: string) {
    const app = new Hono<{ Variables: ServiceAuthVariables }>();
    app.use("/protected", createServiceAuthMiddleware(secret));
    app.get("/protected", (c) => c.json({ actorId: c.get("actorId") }));
    return app;
  }

  it("returns 503 when the service secret is not configured", async () => {
    const response = await buildApp("").request("/protected");
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      code: "api.service_auth_unconfigured",
    });
  });

  it("rejects missing, wrong, and different-length bearer secrets with 401", async () => {
    const app = buildApp("super-secret-value");

    for (const authorization of [
      undefined,
      "Bearer wrong",
      "Bearer super-secret-value-extra",
      "Basic super-secret-value",
    ]) {
      const headers: Record<string, string> = { [ACTOR_ID_HEADER]: "actor-1" };
      if (authorization) headers.authorization = authorization;
      const response = await app.request("/protected", { headers });
      expect(response.status).toBe(401);
      await expect(response.json()).resolves.toMatchObject({ code: "api.unauthorized" });
    }
  });

  it("rejects requests missing the actor header with 401", async () => {
    const app = buildApp("super-secret-value");
    const response = await app.request("/protected", {
      headers: { authorization: "Bearer super-secret-value", [ACTOR_ID_HEADER]: "   " },
    });
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ code: "api.missing_actor" });
  });

  it("sets actorId when the bearer secret and actor header are valid", async () => {
    const app = buildApp("super-secret-value");
    const response = await app.request("/protected", {
      headers: { authorization: "Bearer super-secret-value", [ACTOR_ID_HEADER]: " actor-42 " },
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ actorId: "actor-42" });
  });

  it("accepts a direct user bearer session without trusting X-Futrob-Actor-Id", async () => {
    const verifyBearerSession = vi.fn(async (token: string) =>
      token === "mobile-session-token" ? asActorId("actor-mobile-7") : null,
    );
    const app = new Hono<{ Variables: ServiceAuthVariables }>();
    app.use("/protected", createServiceAuthMiddleware("bff-secret", { verifyBearerSession }));
    app.get("/protected", (c) => c.json({ actorId: c.get("actorId") }));

    const ok = await app.request("/protected", {
      headers: {
        authorization: "Bearer mobile-session-token",
        // Spoofed actor header must be ignored on the direct user bearer path.
        [ACTOR_ID_HEADER]: "actor-superuser",
      },
    });
    expect(ok.status).toBe(200);
    await expect(ok.json()).resolves.toEqual({ actorId: "actor-mobile-7" });
    expect(verifyBearerSession).toHaveBeenCalledWith("mobile-session-token");

    const invalid = await app.request("/protected", {
      headers: { authorization: "Bearer invalid-token" },
    });
    expect(invalid.status).toBe(401);
  });

  it("answers 503 when direct user bearer verification fails upstream", async () => {
    const app = new Hono<{ Variables: ServiceAuthVariables }>();
    app.use(
      "/protected",
      createServiceAuthMiddleware("bff-secret", {
        verifyBearerSession: async () => {
          throw new Error("auth unreachable");
        },
      }),
    );
    app.get("/protected", (c) => c.json({ actorId: c.get("actorId") }));

    const response = await app.request("/protected", {
      headers: { authorization: "Bearer mobile-session-token" },
    });
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ code: "api.auth_unavailable" });
  });
});

describe("createInternalJobAuthMiddleware", () => {
  function buildApp(secret: string) {
    const app = new Hono();
    app.use("/job", createInternalJobAuthMiddleware(secret));
    app.post("/job", (c) => c.json({ ok: true }));
    return app;
  }

  it("enforces the configured bearer secret without requiring an actor header", async () => {
    expect((await buildApp("").request("/job", { method: "POST" })).status).toBe(503);

    const app = buildApp("internal-job-secret");
    expect(
      (
        await app.request("/job", {
          method: "POST",
          headers: { authorization: "Bearer wrong-secret" },
        })
      ).status,
    ).toBe(401);

    const ok = await app.request("/job", {
      method: "POST",
      headers: { authorization: "Bearer internal-job-secret" },
    });
    expect(ok.status).toBe(200);
    await expect(ok.json()).resolves.toEqual({ ok: true });
  });
});
