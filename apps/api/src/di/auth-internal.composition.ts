import { PositiveSessionCache } from "@futrob/identity";
import type { ClockPort } from "@futrob/shared-kernel";
import {
  createCachedBearerSessionVerifier,
  type CachedBearerSession,
} from "@/adapters/identity/cached-bearer-session-verifier.ts";
import {
  createHttpAuthInternalAdapters,
  createHttpBearerSessionResolver,
  createHttpSessionRevocationFeed,
  type AuthInternalAdapters,
} from "@/adapters/identity/http-auth-internal.client.ts";
import { SystemClock } from "@/adapters/organizations/crypto-ports.ts";
import type { ApiEnv } from "@/config/env.ts";
import type { BearerSessionVerifier } from "@/http/middleware/service-auth.ts";

export interface AuthIntegration {
  readonly authInternal: AuthInternalAdapters | undefined;
  readonly verifyBearerSession: BearerSessionVerifier | undefined;
}

/**
 * Wires `apps/api` → `apps/auth` HTTP boundaries from process env inside `di/`. Direct Bearer
 * sessions go through a positive cache of a few seconds that every replica keeps in step with
 * the auth revocation feed (#407, ADR-0036); revoking or erasing an actor through this process
 * also forgets its sessions here at once.
 */
export function createAuthIntegrationFromEnv(
  env: Pick<ApiEnv, "futrobAuthBaseUrl" | "authInternalSecret">,
  fetcher: typeof fetch = fetch,
  clock: ClockPort = new SystemClock(),
): AuthIntegration {
  if (!env.futrobAuthBaseUrl || !env.authInternalSecret) {
    return { authInternal: undefined, verifyBearerSession: undefined };
  }
  const connection = {
    baseUrl: env.futrobAuthBaseUrl,
    internalSecret: env.authInternalSecret,
    fetcher,
  };
  const sessionCache = new PositiveSessionCache<CachedBearerSession>({
    feed: createHttpSessionRevocationFeed(connection),
    clock,
  });
  const adapters = createHttpAuthInternalAdapters(connection);
  const forget = (actorId: string) =>
    sessionCache.invalidateMatching((session) => session.actorId === actorId);
  const authInternal: AuthInternalAdapters = {
    ...adapters,
    sessions: {
      async revokeAll(actorId) {
        forget(actorId);
        await adapters.sessions.revokeAll(actorId);
        forget(actorId);
      },
    },
    identityEraser: {
      async eraseIdentity(actorId) {
        forget(actorId);
        await adapters.identityEraser.eraseIdentity(actorId);
        forget(actorId);
      },
    },
  };
  const verifyBearerSession = createCachedBearerSessionVerifier({
    resolve: createHttpBearerSessionResolver(connection),
    cache: sessionCache,
  });
  return { authInternal, verifyBearerSession };
}
