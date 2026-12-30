import { createFutrobClient, FutrobApiError, type FutrobClient } from "@futrob/sdk";
import { randomUUID } from "expo-crypto";
import { API_BASE_URL } from "@/config/env";
import { getSession } from "@/modules/identity/session-store";
import { onProductUnauthorizedFor } from "@/modules/identity/session-lifecycle";

export { FutrobApiError };

export function isUnauthorized(error: Error | null | undefined): boolean {
  return error instanceof FutrobApiError && error.status === 401;
}

/**
 * Resolves the SDK base URL for mobile requests:
 * - Direct `apps/api` URLs ending in `/v1` (e.g. `https://api.futrob.com/v1`) or explicit
 *   `/api/v1` URLs are used as-is.
 * - Bare web BFF origins (e.g. `http://localhost:3000`, `https://futrob.com`) append `/api/v1`.
 */
export function resolveProductApiBaseUrl(rawBaseUrl: string = API_BASE_URL): string {
  const normalized = rawBaseUrl.replace(/\/+$/, "");
  return /\/v1$/.test(normalized) ? normalized : `${normalized}/api/v1`;
}

/**
 * Typed product-API client for `/v1` (direct `apps/api`) or `/api/v1` (web BFF).
 * The session token stored by `auth-api` (Better Auth) is presented as Bearer —
 * supported since the server enabled the `bearer()` plugin (ADR-0014 follow-up).
 *
 * Token source is SecureStore only. Do not call Better Auth `get-session`
 * to mint a bearer; silent refresh is blocked until a refresh contract exists.
 * Product 401s drop the local session at this boundary for every resource,
 * but only when the rejected bearer is still the stored one.
 */
export function getFutrobClient(baseUrl?: string): FutrobClient {
  return createFutrobClient({
    baseUrl: resolveProductApiBaseUrl(baseUrl),
    getAccessToken: async () => (await getSession())?.token,
    fetchImpl: fetchAndClearSessionOnUnauthorized,
    createRequestId: randomUUID,
  });
}

async function fetchAndClearSessionOnUnauthorized(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const response = await fetch(input, init);
  if (response.status !== 401) return response;
  const bearer = new Headers(init?.headers).get("Authorization")?.replace(/^Bearer /, "");
  if (bearer) {
    await onProductUnauthorizedFor(bearer);
  }
  return response;
}
