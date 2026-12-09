import { describe, expect, it, vi } from "vite-plus/test";
import { createAuthApp, type AuthAppDeps } from "./app.ts";
import { CLIENT_IP_HEADER, PROXY_SECRET_HEADER } from "./client-ip.ts";

function app(overrides: Partial<AuthAppDeps> = {}) {
  const handleAuth = vi.fn(async (_request: Request) => Response.json({ ok: true }));
  const deps: AuthAppDeps = {
    handleAuth,
    checkHealth: async () => true,
    clientIp: { trustedHeader: "x-real-ip" },
    reportDefect: vi.fn(),
    ...overrides,
  };
  return { app: createAuthApp(deps), handleAuth, deps };
}

describe("auth app", () => {
  it("reports health from the schema probe", async () => {
    expect(await (await app().app.request("/meta/health")).json()).toEqual({
      ok: true,
      service: "futrob-auth",
    });
    const down = app({ checkHealth: async () => Promise.reject(new Error("db down")) });
    const response = await down.app.request("/meta/health");
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false, service: "futrob-auth" });
  });

  it("hands /api/auth requests to Better Auth with the resolved client IP", async () => {
    const { app: server, handleAuth } = app();
    const response = await server.request("/api/auth/get-session", {
      headers: {
        "x-real-ip": "203.0.113.4",
        [CLIENT_IP_HEADER]: "6.6.6.6",
        [PROXY_SECRET_HEADER]: "guess",
      },
    });
    expect(response.status).toBe(200);
    const forwarded = handleAuth.mock.calls[0]?.[0];
    expect(new URL(forwarded?.url ?? "").pathname).toBe("/api/auth/get-session");
    expect(forwarded?.headers.get(CLIENT_IP_HEADER)).toBe("203.0.113.4");
    expect(forwarded?.headers.get(PROXY_SECRET_HEADER)).toBeNull();
  });

  it("gzips Better Auth responses when the client accepts it", async () => {
    const session = { actorId: "actor-1", user: { name: "Jugadora ".repeat(40) } };
    const { app: server } = app({ handleAuth: async () => Response.json(session) });

    const gzip = await server.request("/api/auth/get-session", {
      headers: { "Accept-Encoding": "gzip" },
    });
    const identity = await server.request("/api/auth/get-session");

    expect(gzip.headers.get("content-encoding")).toBe("gzip");
    expect(gzip.headers.get("vary")).toBe("Accept-Encoding");
    expect(gzip.headers.get("content-length")).toBeNull();
    const decoded = gzip.body!.pipeThrough(new DecompressionStream("gzip"));
    expect(await new Response(decoded).json()).toEqual(session);
    expect(identity.headers.get("content-encoding")).toBeNull();
    expect(await identity.json()).toEqual(session);
  });

  it("answers 404 outside /api/auth and /meta/health", async () => {
    const { app: server, handleAuth } = app();
    expect((await server.request("/api/v1/players")).status).toBe(404);
    expect((await server.request("/api/authx")).status).toBe(404);
    expect(handleAuth).not.toHaveBeenCalled();
  });

  it("reports handler defects and answers a sanitized 500", async () => {
    const defect = new Error("connection reset");
    const { app: server, deps } = app({ handleAuth: async () => Promise.reject(defect) });
    const response = await server.request("/api/auth/sign-in/email", { method: "POST" });
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      code: "auth.unhandled",
      messageKey: "errors.auth.unhandled",
    });
    expect(deps.reportDefect).toHaveBeenCalledWith(defect);
  });

  it("protects /internal/actors/* with AUTH_INTERNAL_SECRET and delegates actor ops", async () => {
    const unconfigured = app();
    expect(
      (
        await unconfigured.app.request("/internal/actors/actor-1/sessions/revoke", {
          method: "POST",
        })
      ).status,
    ).toBe(503);

    const actors = {
      verifyPassword: vi.fn(async (_actorId: string, password: string) => password === "valid"),
      revokeSessions: vi.fn(async () => undefined),
      eraseIdentity: vi.fn(async () => undefined),
    };
    const resolveSessionActor = vi.fn(async (token: string) =>
      token === "live-token" ? "actor-7" : null,
    );
    const { app: server, handleAuth } = app({
      internal: {
        secret: "internal-auth-secret-of-at-least-32-chars",
        actors,
        resolveSessionActor,
      },
    });

    expect(
      (
        await server.request("/internal/actors/actor-1/sessions/revoke", {
          method: "POST",
          headers: { authorization: "Bearer wrong" },
        })
      ).status,
    ).toBe(401);

    const headers = {
      authorization: "Bearer internal-auth-secret-of-at-least-32-chars",
      "content-type": "application/json",
    };

    const badBody = await server.request("/internal/actors/actor-1/verify-password", {
      method: "POST",
      headers,
      body: JSON.stringify({}),
    });
    expect(badBody.status).toBe(400);

    const verified = await server.request("/internal/actors/actor-1/verify-password", {
      method: "POST",
      headers,
      body: JSON.stringify({ password: "valid" }),
    });
    expect(verified.status).toBe(200);
    await expect(verified.json()).resolves.toEqual({ verified: true });
    expect(actors.verifyPassword).toHaveBeenCalledWith("actor-1", "valid");

    const revoked = await server.request("/internal/actors/actor-1/sessions/revoke", {
      method: "POST",
      headers,
    });
    expect(revoked.status).toBe(200);
    expect(actors.revokeSessions).toHaveBeenCalledWith("actor-1");

    const erased = await server.request("/internal/actors/actor-1/erase-identity", {
      method: "POST",
      headers,
    });
    expect(erased.status).toBe(200);
    expect(actors.eraseIdentity).toHaveBeenCalledWith("actor-1");

    // Session resolution for apps/api runs in process, never through Better Auth's per-IP
    // HTTP limiter that every direct mobile client would otherwise share.
    for (const [token, actorId] of [
      ["live-token", "actor-7"],
      ["expired", null],
    ] as const) {
      const resolved = await server.request("/internal/sessions/resolve", {
        method: "POST",
        headers,
        body: JSON.stringify({ token }),
      });
      expect(resolved.status).toBe(200);
      await expect(resolved.json()).resolves.toEqual({ actorId });
    }
    expect(handleAuth).not.toHaveBeenCalled();
    const missingToken = await server.request("/internal/sessions/resolve", {
      method: "POST",
      headers,
      body: JSON.stringify({}),
    });
    expect(missingToken.status).toBe(400);
    const unauthorized = await server.request("/internal/sessions/resolve", {
      method: "POST",
      headers: { ...headers, authorization: "Bearer wrong" },
      body: JSON.stringify({ token: "live-token" }),
    });
    expect(unauthorized.status).toBe(401);
    expect(resolveSessionActor).toHaveBeenCalledTimes(2);
  });
});
