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

  it("recovers get-session after a pg connection timeout and preserves credentials", async () => {
    const timeout = new Error("Failed query", {
      cause: new Error("Connection terminated due to connection timeout"),
    });
    const handleAuth = vi
      .fn<AuthAppDeps["handleAuth"]>()
      .mockRejectedValueOnce(timeout)
      .mockResolvedValueOnce(Response.json({ actorId: "actor-1" }));
    const { app: server } = app({ handleAuth });
    const response = await server.request("/api/auth/get-session?disableCookieCache=true", {
      headers: { cookie: "session=demo", "x-real-ip": "203.0.113.4" },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ actorId: "actor-1" });
    expect(handleAuth).toHaveBeenCalledTimes(2);
    const second = handleAuth.mock.calls[1]?.[0];
    expect(second?.headers.get("cookie")).toBe("session=demo");
    expect(second?.headers.get(CLIENT_IP_HEADER)).toBe("203.0.113.4");
    expect(second?.url).toContain("?disableCookieCache=true");
  });

  it.each([
    ["Connection terminated due to connection timeout", 2],
    ["timeout exceeded when trying to connect", 1],
  ] as const)("fails closed when the database stays unavailable (%s)", async (message, calls) => {
    const cause = new Error("Failed query with private parameters", { cause: new Error(message) });
    const handleAuth = vi.fn<AuthAppDeps["handleAuth"]>().mockRejectedValue(cause);
    const { app: server, deps } = app({ handleAuth });
    const response = await server.request("/api/auth/get-session");
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      code: "auth.unavailable",
      messageKey: "errors.auth.unavailable",
    });
    expect(handleAuth).toHaveBeenCalledTimes(calls);
    expect(deps.reportDefect).toHaveBeenCalledWith(cause);
  });

  it("never replays sign-in, aborted checks, or unexpected session defects", async () => {
    const timeout = new Error("Connection terminated due to connection timeout");
    const handleAuth = vi
      .fn<AuthAppDeps["handleAuth"]>()
      .mockRejectedValueOnce(timeout)
      .mockRejectedValueOnce(timeout)
      .mockRejectedValueOnce(new Error("unexpected failure"));
    const { app: server } = app({ handleAuth });
    await server.request("/api/auth/sign-in/email", { method: "POST" });
    expect(handleAuth).toHaveBeenCalledOnce();
    await server.request("/api/auth/get-session", { signal: AbortSignal.abort() });
    expect(handleAuth).toHaveBeenCalledTimes(2);
    expect((await server.request("/api/auth/get-session")).status).toBe(500);
    expect(handleAuth).toHaveBeenCalledTimes(3);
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
    const resolveSession = vi.fn(async (token: string) =>
      token === "live-token"
        ? { actorId: "actor-7", userId: "user-7", expiresAt: new Date("2027-01-01T00:00:00.000Z") }
        : null,
    );
    const { app: server, handleAuth } = app({
      internal: {
        secret: "internal-auth-secret-of-at-least-32-chars",
        actors,
        resolveSession,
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
    for (const [token, body] of [
      [
        "live-token",
        { actorId: "actor-7", userId: "user-7", expiresAt: "2027-01-01T00:00:00.000Z" },
      ],
      ["expired", { actorId: null }],
    ] as const) {
      const resolved = await server.request("/internal/sessions/resolve", {
        method: "POST",
        headers,
        body: JSON.stringify({ token }),
      });
      expect(resolved.status).toBe(200);
      await expect(resolved.json()).resolves.toEqual(body);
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
    expect(resolveSession).toHaveBeenCalledTimes(2);
  });

  it("serves session revocations to the API secret and the web proxy secret only (#407)", async () => {
    const readSessionRevocations = vi.fn(async (since: Date | null) => ({
      serverTime: new Date("2026-12-15T10:00:00.000Z"),
      revocations: since
        ? []
        : [{ userId: "user-7", revokedAt: new Date("2026-12-15T09:59:50.000Z") }],
      truncated: false,
    }));
    const { app: server } = app({
      clientIp: { proxySecret: "web-proxy-secret" },
      internal: {
        secret: "internal-auth-secret-of-at-least-32-chars",
        actors: {
          verifyPassword: vi.fn(),
          revokeSessions: vi.fn(),
          eraseIdentity: vi.fn(),
        },
        resolveSession: vi.fn(),
        readSessionRevocations,
      },
    });
    const path = "/internal/sessions/revocations";

    expect((await server.request(path)).status).toBe(401);
    expect(
      (await server.request(path, { headers: { [PROXY_SECRET_HEADER]: "guess" } })).status,
    ).toBe(401);
    expect(
      (await server.request(path, { headers: { authorization: "Bearer wrong" } })).status,
    ).toBe(401);

    const fromWeb = await server.request(path, {
      headers: { [PROXY_SECRET_HEADER]: "web-proxy-secret" },
    });
    expect(fromWeb.status).toBe(200);
    expect(fromWeb.headers.get("cache-control")).toBe("no-store");
    await expect(fromWeb.json()).resolves.toEqual({
      serverTime: "2026-12-15T10:00:00.000Z",
      revocations: [{ userId: "user-7", revokedAt: "2026-12-15T09:59:50.000Z" }],
      truncated: false,
    });

    const fromApi = await server.request(`${path}?since=2026-12-15T09:59:55.000Z`, {
      headers: { authorization: "Bearer internal-auth-secret-of-at-least-32-chars" },
    });
    expect(fromApi.status).toBe(200);
    expect(readSessionRevocations).toHaveBeenLastCalledWith(new Date("2026-12-15T09:59:55.000Z"));

    const invalid = await server.request(`${path}?since=yesterday`, {
      headers: { [PROXY_SECRET_HEADER]: "web-proxy-secret" },
    });
    expect(invalid.status).toBe(400);

    // The proxy secret opens this read only, never the actor operations.
    const actorOp = await server.request("/internal/actors/actor-1/sessions/revoke", {
      method: "POST",
      headers: { [PROXY_SECRET_HEADER]: "web-proxy-secret" },
    });
    expect(actorOp.status).toBe(401);
  });
});
