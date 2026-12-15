import { PositiveSessionCache, type SessionRevocationFeedPort } from "@futrob/identity";
import { z } from "zod";
import { AuthServiceUnavailableError } from "./auth-errors.ts";

/** A `get-session` answer the Worker may reuse for a few seconds (#407, ADR-0036). */
export interface WebCachedSession {
  readonly actorId: string;
  readonly userName: string | null;
  readonly userId: string;
  readonly expiresAt: Date;
}

export type WebSessionCache = PositiveSessionCache<WebCachedSession>;

/** Path of the auth revocation feed; web reads it with its proxy secret. */
export const SESSION_REVOCATIONS_PATH = "/internal/sessions/revocations";

const revocationFeedSchema = z.object({
  serverTime: z.iso.datetime({ offset: true }),
  revocations: z.array(
    z.object({ userId: z.string().min(1), revokedAt: z.iso.datetime({ offset: true }) }),
  ),
  truncated: z.boolean(),
});

/** Reads the feed through the auth binding, which adds the proxy secret. */
export function createAuthRevocationFeed(
  get: (pathAndQuery: string) => Promise<Response>,
): SessionRevocationFeedPort {
  return {
    async read(since) {
      const query = since ? `?since=${encodeURIComponent(since.toISOString())}` : "";
      const unavailable = (message: string) =>
        new AuthServiceUnavailableError({ code: "auth.unavailable", message });
      let response: Response;
      try {
        response = await get(`${SESSION_REVOCATIONS_PATH}${query}`);
      } catch {
        throw unavailable("Session revocation feed request failed");
      }
      if (!response.ok) {
        throw unavailable(`Session revocation feed returned HTTP ${response.status}`);
      }
      const feed = revocationFeedSchema.safeParse(await response.json().catch(() => null));
      if (!feed.success) throw unavailable("Session revocation feed answered an unexpected body");
      const parsed = feed.data;
      return {
        serverTime: new Date(parsed.serverTime),
        revocations: parsed.revocations.map(({ userId, revokedAt }) => ({
          userId,
          revokedAt: new Date(revokedAt),
        })),
        truncated: parsed.truncated,
      };
    },
  };
}

/** Better Auth's cookies (default prefix, with or without `__Secure-`). */
function isAuthCookie(name: string): boolean {
  return name.startsWith("better-auth.") || name.startsWith("__Secure-better-auth.");
}

function base64url(bytes: ArrayBuffer): string {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/**
 * One-way fingerprint of everything `get-session` reads as a credential: `Authorization` and
 * Better Auth's cookies, in a fixed order. Null when the request carries none, so a signed-out
 * visit never shares an entry. The cache holds this hash, never the credential.
 */
export async function sessionCredentialFingerprint(request: Request): Promise<string | null> {
  const parts: string[] = [];
  const authorization = request.headers.get("authorization");
  if (authorization) parts.push(`authorization=${authorization}`);
  const cookies = (request.headers.get("cookie") ?? "")
    .split(";")
    .map((pair) => pair.trim())
    .filter((pair) => isAuthCookie(pair.split("=", 1)[0] ?? ""))
    .sort();
  parts.push(...cookies.map((cookie) => `cookie:${cookie}`));
  if (parts.length === 0) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(parts.join("\n")));
  return base64url(digest);
}

const sharedCaches = new Map<string, WebSessionCache>();

/**
 * One cache per auth configuration in this isolate. Each request syncs the feed itself when the
 * last sync is stale: a Worker must not await another request's I/O.
 */
export function sharedWebSessionCache(
  configKey: string,
  get: (pathAndQuery: string) => Promise<Response>,
): WebSessionCache {
  let cache = sharedCaches.get(configKey);
  if (!cache) {
    cache = new PositiveSessionCache<WebCachedSession>({
      feed: createAuthRevocationFeed(get),
      clock: { now: () => new Date() },
      shareSyncAcrossCallers: false,
    });
    sharedCaches.set(configKey, cache);
  }
  return cache;
}
