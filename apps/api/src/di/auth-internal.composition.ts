import {
  createHttpAuthInternalAdapters,
  createHttpBearerSessionVerifier,
  type AuthInternalAdapters,
} from "@/adapters/identity/http-auth-internal.client.ts";
import type { ApiEnv } from "@/config/env.ts";
import type { BearerSessionVerifier } from "@/http/middleware/service-auth.ts";

export interface AuthIntegration {
  readonly authInternal: AuthInternalAdapters | undefined;
  readonly verifyBearerSession: BearerSessionVerifier | undefined;
}

/** Wires `apps/api` → `apps/auth` HTTP boundaries from process env inside `di/`. */
export function createAuthIntegrationFromEnv(
  env: Pick<ApiEnv, "futrobAuthBaseUrl" | "authInternalSecret">,
  fetcher: typeof fetch = fetch,
): AuthIntegration {
  const authInternal =
    env.futrobAuthBaseUrl && env.authInternalSecret
      ? createHttpAuthInternalAdapters({
          baseUrl: env.futrobAuthBaseUrl,
          internalSecret: env.authInternalSecret,
          fetcher,
        })
      : undefined;
  const verifyBearerSession =
    env.futrobAuthBaseUrl && env.authInternalSecret
      ? createHttpBearerSessionVerifier({
          baseUrl: env.futrobAuthBaseUrl,
          internalSecret: env.authInternalSecret,
          fetcher,
        })
      : undefined;
  return { authInternal, verifyBearerSession };
}
