import { createHash } from "node:crypto";
import type { PositiveSessionCache } from "@futrob/identity";
import type { ActorId } from "@futrob/shared-kernel";
import type { BearerSessionVerifier } from "@/http/middleware/service-auth.ts";
import type { BearerSessionResolver } from "./http-auth-internal.client.ts";

export interface CachedBearerSession {
  readonly actorId: ActorId;
  readonly userId: string;
  readonly expiresAt: Date;
}

/** One-way fingerprint of a Bearer token: the cache never holds the credential itself. */
export function bearerTokenFingerprint(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}

/**
 * Bearer verification for direct native clients through the positive session cache (#407,
 * ADR-0036): a valid session is reused for a few seconds, bounded by its expiry and dropped as
 * soon as the auth revocation feed reports its user (every replica reads the feed). A session
 * `apps/auth` resolves without `userId`/`expiresAt`, or without an actor, is never cached.
 */
export function createCachedBearerSessionVerifier(input: {
  readonly resolve: BearerSessionResolver;
  readonly cache: PositiveSessionCache<CachedBearerSession>;
}): BearerSessionVerifier {
  return async (token) => {
    let uncached: ActorId | null = null;
    const cached = await input.cache.resolve(bearerTokenFingerprint(token), async () => {
      const session = await input.resolve(token);
      if (session.actorId && session.userId && session.expiresAt) {
        return { actorId: session.actorId, userId: session.userId, expiresAt: session.expiresAt };
      }
      uncached = session.actorId;
      return null;
    });
    return cached?.actorId ?? uncached;
  };
}
