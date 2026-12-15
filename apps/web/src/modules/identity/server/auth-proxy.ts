import { z } from "zod";
import { apiErrorResponse } from "@/shared/infrastructure/http/api-response.ts";
import { AuthServiceUnavailableError } from "./auth-errors.ts";
import {
  sessionCredentialFingerprint,
  sharedWebSessionCache,
  type WebSessionCache,
} from "./session-cache.ts";

export const AUTH_PROXY_TIMEOUT_MS = 10_000;
/** Placeholder origin; `createHttpAuthService` rewrites it to `FUTROB_AUTH_BASE_URL`. */
const AUTH_SERVICE_ORIGIN = "https://futrob-auth.internal";
/** apps/auth reads the client IP from this header, only next to a valid proxy secret. */
export const AUTH_CLIENT_IP_HEADER = "x-futrob-client-ip";
export const AUTH_PROXY_SECRET_HEADER = "x-futrob-proxy-secret";
const AUTH_SESSION_PATH = "/api/auth/get-session";

const HOP_BY_HOP_HEADERS = [
  "connection",
  "forwarded",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "host",
  "x-forwarded-for",
  "x-real-ip",
  AUTH_CLIENT_IP_HEADER,
  AUTH_PROXY_SECRET_HEADER,
] as const;

/** Entity headers from a BFF POST/PUT must not ride along on GET /get-session. */
const ENTITY_BODY_HEADERS = [
  "content-encoding",
  "content-language",
  "content-length",
  "content-range",
  "content-type",
] as const;

/** How web reaches apps/auth; `createHttpAuthService` is the deployed implementation. */
export interface AuthServiceBinding {
  fetch(request: Request): Promise<Response>;
  /**
   * Identifies the configuration behind this binding. Bindings with the same key share one
   * `get-session` lookup per `Request`, even when they are separate objects. Without a key the
   * binding object itself is the identity.
   */
  readonly configKey?: string;
  /**
   * Short positive cache of `get-session` answers, kept in step with the auth revocation feed
   * (#407, ADR-0036). Without it every lookup asks apps/auth.
   */
  readonly sessionCache?: WebSessionCache;
}

/**
 * Calls apps/auth over HTTP at `baseUrl`. Every request carries the proxy secret, so
 * auth trusts the client IP that `buildAuthProxyHeaders` forwards.
 */
export function createHttpAuthService(input: {
  readonly baseUrl: string;
  readonly proxySecret: string;
  readonly fetcher?: typeof fetch;
}): AuthServiceBinding {
  const base = new URL(input.baseUrl);
  const fetcher = input.fetcher ?? fetch;
  const forward = (request: Request) => {
    const source = new URL(request.url);
    const target = new URL(`${source.pathname}${source.search}`, base);
    const forwarded = new Request(target, request);
    forwarded.headers.set(AUTH_PROXY_SECRET_HEADER, input.proxySecret);
    return fetcher(forwarded);
  };
  // A custom fetcher is a different transport, so it never shares lookups or cached sessions.
  if (input.fetcher) return { fetch: forward };
  const configKey = `${base.href}\n${input.proxySecret}`;
  return {
    configKey,
    fetch: forward,
    sessionCache: sharedWebSessionCache(configKey, (pathAndQuery) =>
      forward(
        new Request(`${AUTH_SERVICE_ORIGIN}${pathAndQuery}`, {
          headers: { accept: "application/json" },
          signal: AbortSignal.timeout(AUTH_PROXY_TIMEOUT_MS),
        }),
      ),
    ),
  };
}

/** The auth service configured for this Worker, or undefined when either variable is missing. */
export function authServiceFromBindings(bindings: {
  readonly FUTROB_AUTH_BASE_URL?: string;
  readonly AUTH_PROXY_SECRET?: string;
}): AuthServiceBinding | undefined {
  const baseUrl = bindings.FUTROB_AUTH_BASE_URL?.trim();
  const proxySecret = bindings.AUTH_PROXY_SECRET?.trim();
  if (!baseUrl || !proxySecret) return undefined;
  return createHttpAuthService({ baseUrl, proxySecret });
}

export function isAuthApiPath(pathname: string): boolean {
  return pathname === "/api/auth" || pathname.startsWith("/api/auth/");
}

export function buildAuthProxyTarget(incoming: URL): string | undefined {
  if (!isAuthApiPath(incoming.pathname)) {
    return undefined;
  }
  return `${AUTH_SERVICE_ORIGIN}${incoming.pathname}${incoming.search}`;
}

export function stripHopByHopHeaders(headers: Headers): Headers {
  const next = new Headers(headers);
  for (const name of HOP_BY_HOP_HEADERS) {
    next.delete(name);
  }
  for (const name of [...next.keys()]) {
    if (name.startsWith("cf-")) {
      next.delete(name);
    }
  }
  return next;
}

export function buildAuthProxyHeaders(request: Request, incoming: URL): Headers {
  // Cloudflare sets CF-Connecting-IP on the request that reached this Worker.
  const clientIp = request.headers.get("cf-connecting-ip");
  const headers = stripHopByHopHeaders(request.headers);
  if (clientIp) {
    headers.set(AUTH_CLIENT_IP_HEADER, clientIp);
  }
  headers.set("x-forwarded-host", incoming.host);
  headers.set("x-forwarded-proto", incoming.protocol.replace(/:$/, ""));
  return headers;
}

/** Session lookup is always GET; drop the originating request's entity headers. */
export function buildAuthSessionHeaders(request: Request, incoming: URL): Headers {
  const headers = buildAuthProxyHeaders(request, incoming);
  for (const name of ENTITY_BODY_HEADERS) {
    headers.delete(name);
  }
  return headers;
}

export async function proxyAuthRequest(
  request: Request,
  authService: AuthServiceBinding,
  timeoutMs: number = AUTH_PROXY_TIMEOUT_MS,
): Promise<Response> {
  const incoming = new URL(request.url);
  const target = buildAuthProxyTarget(incoming);
  if (!target) {
    return new Response(null, { status: 404 });
  }

  const method = request.method.toUpperCase();
  const mutates = method !== "GET" && method !== "HEAD";
  const body = mutates ? await request.arrayBuffer() : undefined;
  // Sign-out, revocations, password and account changes: this isolate forgets the credential
  // before and after auth answers; other isolates learn it from the revocation feed.
  const cache = mutates ? authService.sessionCache : undefined;
  const fingerprint = cache ? await sessionCredentialFingerprint(request) : null;
  if (cache && fingerprint) cache.invalidate(fingerprint);
  const upstream = await authService.fetch(
    new Request(target, {
      method: request.method,
      headers: buildAuthProxyHeaders(request, incoming),
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    }),
  );
  if (cache && fingerprint) cache.invalidate(fingerprint);

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: stripHopByHopHeaders(upstream.headers),
  });
}

export async function forwardAuthRequest(
  request: Request,
  authService: AuthServiceBinding | undefined,
  timeoutMs: number = AUTH_PROXY_TIMEOUT_MS,
): Promise<Response> {
  if (!authService) {
    return apiErrorResponse(503, {
      code: "auth.misconfigured",
      messageKey: "errors.auth.misconfigured",
    });
  }

  try {
    return await proxyAuthRequest(request, authService, timeoutMs);
  } catch (error) {
    const message = error instanceof Error ? error.message : "auth proxy failed";
    console.error(JSON.stringify({ event: "auth.proxy.upstream_failed", message }));
    return apiErrorResponse(502, {
      code: "auth.unavailable",
      messageKey: "errors.auth.unavailable",
    });
  }
}

export interface AuthSessionSnapshot {
  readonly actorId: string;
  readonly userName: string | null;
}

const authSessionSnapshotSchema = z.object({
  actorId: z.string().min(1).nullish(),
  user: z.object({ id: z.string().min(1).nullish(), name: z.string().nullish() }).nullish(),
  // Only read to bound the session cache: a missing or odd value just skips caching.
  session: z
    .object({ expiresAt: z.iso.datetime({ offset: true }).nullish().catch(null) })
    .nullish()
    .catch(null),
});

/** A looked-up session with what the cache needs to bound and revoke it, when auth sends it. */
interface LookedUpSession extends AuthSessionSnapshot {
  readonly userId: string | null;
  readonly expiresAt: Date | null;
}

interface CachedSessionEntry {
  readonly key: AuthServiceBinding | string;
  readonly promise: Promise<AuthSessionSnapshot | null>;
}

/**
 * Per-request memoization so multiple SSR/BFF helpers evaluating the same
 * `Request` share a single `get-session` round trip to `apps/auth`. Entries match by the
 * binding's `configKey`: `authServiceFromBindings` builds a new binding on every call, so
 * comparing objects missed every time. The in-flight promise is shared, so concurrent
 * readers wait on one call. Failed lookups are evicted so retries are never poisoned.
 */
const requestSessionCache = new WeakMap<Request, CachedSessionEntry>();

function sessionCacheKey(authService: AuthServiceBinding): AuthServiceBinding | string {
  return authService.configKey ?? authService;
}

/**
 * Resolve the authenticated ActorId and display name in a single `get-session`
 * call through apps/auth (ADR-0021); web reads no session, user or identity
 * tables. `null` means no session or no provisioned actor.
 */
export async function fetchAuthSession(
  request: Request,
  authService: AuthServiceBinding,
  timeoutMs: number = AUTH_PROXY_TIMEOUT_MS,
): Promise<AuthSessionSnapshot | null> {
  const key = sessionCacheKey(authService);
  const cached = requestSessionCache.get(request);
  if (cached && cached.key === key) {
    return cached.promise;
  }

  const pending = resolveAuthSession(request, authService, timeoutMs).catch((error) => {
    if (requestSessionCache.get(request)?.promise === pending) {
      requestSessionCache.delete(request);
    }
    throw error;
  });
  requestSessionCache.set(request, { key, promise: pending });
  return pending;
}

const snapshotOf = (session: AuthSessionSnapshot): AuthSessionSnapshot => ({
  actorId: session.actorId,
  userName: session.userName,
});

/**
 * Answers from the positive session cache when the binding has one and the request carries a
 * credential; otherwise, and on every miss, asks apps/auth. Only a session with an actor, a user
 * and an expiry is kept (#407).
 */
async function resolveAuthSession(
  request: Request,
  authService: AuthServiceBinding,
  timeoutMs: number,
): Promise<AuthSessionSnapshot | null> {
  const cache = authService.sessionCache;
  const fingerprint = cache ? await sessionCredentialFingerprint(request) : null;
  if (!cache || !fingerprint) {
    const session = await performAuthSessionLookup(request, authService, timeoutMs);
    return session ? snapshotOf(session) : null;
  }
  let uncached: AuthSessionSnapshot | null = null;
  const cached = await cache.resolve(fingerprint, async () => {
    const session = await performAuthSessionLookup(request, authService, timeoutMs);
    if (session?.userId && session.expiresAt) {
      return { ...snapshotOf(session), userId: session.userId, expiresAt: session.expiresAt };
    }
    uncached = session ? snapshotOf(session) : null;
    return null;
  });
  return cached ? snapshotOf(cached) : uncached;
}

async function performAuthSessionLookup(
  request: Request,
  authService: AuthServiceBinding,
  timeoutMs: number,
): Promise<LookedUpSession | null> {
  const incoming = new URL(request.url);
  try {
    const upstream = await authService.fetch(
      new Request(`${AUTH_SERVICE_ORIGIN}${AUTH_SESSION_PATH}`, {
        method: "GET",
        headers: buildAuthSessionHeaders(request, incoming),
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      }),
    );

    if (upstream.status === 401 || upstream.status === 403) {
      return null;
    }
    if (!upstream.ok) {
      throw new AuthServiceUnavailableError({
        code: "auth.unavailable",
        message: "Authentication service is unavailable",
      });
    }

    const raw: unknown = await upstream.json().catch(() => null);
    if (raw == null) {
      return null;
    }
    const parsed = authSessionSnapshotSchema.safeParse(raw);
    if (!parsed.success || !parsed.data.actorId) {
      return null;
    }
    const trimmedName = parsed.data.user?.name?.trim();
    return {
      actorId: parsed.data.actorId,
      userName: trimmedName ? trimmedName : null,
      userId: parsed.data.user?.id ?? null,
      expiresAt: parsed.data.session?.expiresAt ? new Date(parsed.data.session.expiresAt) : null,
    };
  } catch (error) {
    if (error instanceof AuthServiceUnavailableError) {
      throw error;
    }
    const message = error instanceof Error ? error.message : "auth session lookup failed";
    console.error(JSON.stringify({ event: "auth.session.upstream_failed", message }));
    throw new AuthServiceUnavailableError({
      code: "auth.unavailable",
      message,
    });
  }
}

/**
 * Resolve the authenticated ActorId through apps/auth. `get-session` carries the
 * actor provisioned by apps/auth (ADR-0021); web reads no session, user or
 * identity tables. `null` means no session or no provisioned actor.
 */
export async function fetchAuthSessionActorId(
  request: Request,
  authService: AuthServiceBinding,
  timeoutMs: number = AUTH_PROXY_TIMEOUT_MS,
): Promise<string | null> {
  const session = await fetchAuthSession(request, authService, timeoutMs);
  return session?.actorId ?? null;
}
