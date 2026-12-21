import { createHash, timingSafeEqual } from "node:crypto";
import type { HttpBindings } from "@hono/node-server";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { z } from "zod";
import { authPoolTimeout } from "./adapters/auth/database.ts";
import type { InternalActorOperations } from "./adapters/auth/internal-actor-operations.ts";
import type { SessionRevocationReader } from "./adapters/auth/session-revocations.ts";
import {
  PROXY_SECRET_HEADER,
  resolveClientIp,
  withClientIp,
  type ClientIpPolicy,
} from "./client-ip.ts";

/** A Bearer session as `apps/api` caches it: whose it is and until when it is valid. */
export interface ResolvedSession {
  readonly actorId: string | null;
  readonly userId: string;
  readonly expiresAt: Date;
}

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
     * Resolves a user's Bearer session token for `apps/api`. Runs in process, outside Better
     * Auth's per-IP HTTP rate limit: every direct mobile request reaches auth from the API's
     * address, and the API applies its own per-client limit (ADR-0034).
     */
    readonly resolveSession: (token: string) => Promise<ResolvedSession | null>;
    /**
     * Revocations recorded since a cursor, for the web and API session caches (#407). Readable
     * with the internal secret (API) or the proxy secret (web), which never sees the former.
     */
    readonly readSessionRevocations?: SessionRevocationReader;
  };
}

const verifyPasswordBodySchema = z.object({
  password: z.string(),
});

const resolveSessionBodySchema = z.object({
  token: z.string().min(1).max(4096),
});

function isSessionCheck(request: { readonly method: string; readonly path: string }) {
  return request.method === "GET" && request.path === "/api/auth/get-session";
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

function isAuthorizedInternal(authorization: string | undefined, secret: string): boolean {
  if (!authorization || !secret) return false;
  return timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`));
}

function isTrustedProxy(presented: string | undefined, secret: string | undefined): boolean {
  if (!presented || !secret) return false;
  return timingSafeEqual(digest(presented), digest(secret));
}

const revocationsQuerySchema = z.object({ since: z.iso.datetime({ offset: true }).optional() });

/**
 * futrob-auth HTTP surface (ADR-0015): `/api/auth/*` (Better Auth),
 * `/internal/actors/*`, `/internal/sessions/resolve` and `/internal/sessions/revocations`
 * (service-authenticated operations for `apps/api`; web reads the revocations too),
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

  // Registered before the `/internal/*` guard: web reads it with its proxy secret.
  app.get("/internal/sessions/revocations", async (c) => {
    const read = deps.internal?.readSessionRevocations;
    if (!read) {
      return c.json(
        { code: "auth.internal_unconfigured", messageKey: "errors.auth.internal_unconfigured" },
        503,
      );
    }
    const authorized =
      isAuthorizedInternal(c.req.header("authorization"), deps.internal?.secret ?? "") ||
      isTrustedProxy(c.req.header(PROXY_SECRET_HEADER), deps.clientIp.proxySecret);
    if (!authorized) {
      return c.json(
        { code: "auth.internal_unauthorized", messageKey: "errors.auth.internal_unauthorized" },
        401,
      );
    }
    const query = revocationsQuerySchema.safeParse({ since: c.req.query("since") });
    if (!query.success) {
      return c.json(
        { code: "auth.invalid_request", messageKey: "errors.auth.invalid_request" },
        400,
      );
    }
    const feed = await read(query.data.since ? new Date(query.data.since) : null);
    c.header("cache-control", "no-store");
    return c.json({
      serverTime: feed.serverTime.toISOString(),
      revocations: feed.revocations.map(({ userId, revokedAt }) => ({
        userId,
        revokedAt: revokedAt.toISOString(),
      })),
      truncated: feed.truncated,
    });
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
    const session = await deps.internal!.resolveSession(parsed.data.token);
    // `userId` and `expiresAt` let the API cache the answer until revocation or expiry (#407).
    return c.json(
      session
        ? {
            actorId: session.actorId,
            userId: session.userId,
            expiresAt: session.expiresAt.toISOString(),
          }
        : { actorId: null },
    );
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
    const forwarded = withClientIp(request, ip);
    if (!isSessionCheck(c.req)) {
      return deps.handleAuth(forwarded);
    }
    try {
      return await deps.handleAuth(forwarded);
    } catch (cause) {
      // One fresh session check if opening a socket failed. A full pool needs less load.
      if (forwarded.signal.aborted || authPoolTimeout(cause) !== "connect_timeout") throw cause;
      console.warn(JSON.stringify({ event: "auth.session.retry", reason: "connect_timeout" }));
      return deps.handleAuth(forwarded);
    }
  });

  app.notFound(() => new Response(null, { status: 404 }));

  app.onError((cause, c) => {
    const reason = isSessionCheck(c.req) ? authPoolTimeout(cause) : null;
    if (reason) {
      console.error(JSON.stringify({ event: "auth.session.unavailable", reason }));
      deps.reportDefect(cause);
      c.header("Cache-Control", "no-store");
      return c.json({ code: "auth.unavailable", messageKey: "errors.auth.unavailable" }, 503);
    }
    console.error(
      JSON.stringify({ event: "auth.request.failed", sessionCheck: isSessionCheck(c.req) }),
    );
    deps.reportDefect(cause);
    return c.json({ code: "auth.unhandled", messageKey: "errors.auth.unhandled" }, 500);
  });

  return app;
}
