import { createHash, timingSafeEqual } from "node:crypto";
import type { HttpBindings } from "@hono/node-server";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { z } from "zod";
import type { InternalActorOperations } from "./adapters/auth/internal-actor-operations.ts";
import { resolveClientIp, withClientIp, type ClientIpPolicy } from "./client-ip.ts";

export interface AuthAppDeps {
  /** Better Auth's fetch handler. */
  readonly handleAuth: (request: Request) => Promise<Response>;
  /** True when Postgres answers and the auth tables exist. */
  readonly checkHealth: () => Promise<boolean>;
  readonly clientIp: ClientIpPolicy;
  readonly reportDefect: (cause: unknown) => void;
  /** Internal service surface called by `apps/api` for auth-owned actor operations. */
  readonly internal?: {
    readonly secret?: string;
    readonly actors: InternalActorOperations;
    /**
     * Resolves a user's Bearer session token to its ActorId for `apps/api`. Runs in process,
     * outside Better Auth's per-IP HTTP rate limit: every direct mobile request reaches auth
     * from the API's address, and the API applies its own per-client limit (ADR-0034).
     */
    readonly resolveSessionActor: (token: string) => Promise<string | null>;
  };
}

const verifyPasswordBodySchema = z.object({
  password: z.string(),
});

const resolveSessionBodySchema = z.object({
  token: z.string().min(1).max(4096),
});

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

function isAuthorizedInternal(authorization: string | undefined, secret: string): boolean {
  if (!authorization || !secret) return false;
  return timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`));
}

/**
 * futrob-auth HTTP surface (ADR-0015): `/api/auth/*` (Better Auth),
 * `/internal/actors/*` and `/internal/sessions/resolve` (service-authenticated operations
 * for `apps/api`),
 * and `/meta/health`. Everything else is 404.
 */
export function createAuthApp(deps: AuthAppDeps) {
  const app = new Hono<{ Bindings: Partial<HttpBindings> }>();

  // gzip/deflate negotiated from Accept-Encoding, with `Vary: Accept-Encoding`. Registered
  // first so it wraps every route, Better Auth's responses included.
  app.use(compress());

  app.get("/meta/health", async (c) => {
    const ok = await deps.checkHealth().catch(() => false);
    return c.json({ ok, service: "futrob-auth" }, ok ? 200 : 503);
  });

  app.use("/internal/*", async (c, next) => {
    const secret = deps.internal?.secret;
    if (!deps.internal || !secret) {
      return c.json(
        { code: "auth.internal_unconfigured", messageKey: "errors.auth.internal_unconfigured" },
        503,
      );
    }
    if (!isAuthorizedInternal(c.req.header("authorization"), secret)) {
      return c.json(
        { code: "auth.internal_unauthorized", messageKey: "errors.auth.internal_unauthorized" },
        401,
      );
    }
    await next();
  });

  app.post("/internal/sessions/resolve", async (c) => {
    const raw: unknown = await c.req.json().catch(() => null);
    const parsed = resolveSessionBodySchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { code: "auth.invalid_request", messageKey: "errors.auth.invalid_request" },
        400,
      );
    }
    const actorId = await deps.internal!.resolveSessionActor(parsed.data.token);
    return c.json({ actorId });
  });

  app.post("/internal/actors/:actorId/verify-password", async (c) => {
    const actorId = c.req.param("actorId").trim();
    const raw: unknown = await c.req.json().catch(() => null);
    const parsed = verifyPasswordBodySchema.safeParse(raw);
    if (!actorId || !parsed.success) {
      return c.json(
        { code: "auth.invalid_request", messageKey: "errors.auth.invalid_request" },
        400,
      );
    }
    const verified = await deps.internal!.actors.verifyPassword(actorId, parsed.data.password);
    return c.json({ verified });
  });

  app.post("/internal/actors/:actorId/sessions/revoke", async (c) => {
    const actorId = c.req.param("actorId").trim();
    if (!actorId) {
      return c.json(
        { code: "auth.invalid_request", messageKey: "errors.auth.invalid_request" },
        400,
      );
    }
    await deps.internal!.actors.revokeSessions(actorId);
    return c.json({ ok: true });
  });

  app.post("/internal/actors/:actorId/erase-identity", async (c) => {
    const actorId = c.req.param("actorId").trim();
    if (!actorId) {
      return c.json(
        { code: "auth.invalid_request", messageKey: "errors.auth.invalid_request" },
        400,
      );
    }
    await deps.internal!.actors.eraseIdentity(actorId);
    return c.json({ ok: true });
  });

  app.all("/api/auth/*", async (c) => {
    const request = c.req.raw;
    const ip = resolveClientIp(
      request.headers,
      c.env?.incoming?.socket.remoteAddress,
      deps.clientIp,
    );
    return deps.handleAuth(withClientIp(request, ip));
  });

  app.notFound(() => new Response(null, { status: 404 }));

  app.onError((cause, c) => {
    console.error(JSON.stringify({ event: "auth.request.failed" }));
    deps.reportDefect(cause);
    return c.json({ code: "auth.unhandled", messageKey: "errors.auth.unhandled" }, 500);
  });

  return app;
}
