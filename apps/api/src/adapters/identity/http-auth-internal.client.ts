import type {
  ActorIdentityEraserPort,
  ActorSessionsPort,
  CredentialVerifierPort,
} from "@futrob/identity";
import { asActorId, type ActorId } from "@futrob/shared-kernel";
import { z } from "zod";
import { AuthInternalServiceError } from "@/context/auth-internal-error.ts";
import type { BearerSessionVerifier } from "@/http/middleware/service-auth.ts";

export { AuthInternalServiceError };

export const AUTH_INTERNAL_TIMEOUT_MS = 5_000;

export interface AuthInternalAdapters {
  readonly credentials: CredentialVerifierPort;
  readonly sessions: ActorSessionsPort;
  readonly identityEraser: ActorIdentityEraserPort;
}

const verifyPasswordResponseSchema = z.object({
  verified: z.boolean(),
});

const resolveSessionResponseSchema = z.object({
  actorId: z.string().min(1).nullable(),
});

interface VerifyPasswordRequestBody {
  readonly password: string;
}

/**
 * HTTP client for auth-owned operations served by `apps/auth` (`/internal/actors/*`).
 * Restores ADR-0021 ownership so `apps/api` never reads or writes `auth_*` or `identity_subjects`.
 */
export function createHttpAuthInternalAdapters(input: {
  readonly baseUrl: string;
  readonly internalSecret: string;
  readonly fetcher?: typeof fetch;
  readonly timeoutMs?: number;
}): AuthInternalAdapters {
  const base = new URL(input.baseUrl);
  const fetcher = input.fetcher ?? fetch;
  const timeoutMs = input.timeoutMs ?? AUTH_INTERNAL_TIMEOUT_MS;

  async function postInternal(path: string, body?: VerifyPasswordRequestBody): Promise<Response> {
    const target = new URL(path, base);
    const headers = new Headers({
      Authorization: `Bearer ${input.internalSecret}`,
      Accept: "application/json",
    });
    if (body !== undefined) {
      headers.set("Content-Type", "application/json");
    }
    let response: Response;
    try {
      response = await fetcher(target, {
        method: "POST",
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new AuthInternalServiceError({
        code: "auth.internal_unavailable",
        message: "Auth internal service request failed",
      });
    }
    if (!response.ok) {
      throw new AuthInternalServiceError({
        code: "auth.internal_unavailable",
        message: `Auth internal service returned HTTP ${response.status}`,
      });
    }
    return response;
  }

  return {
    credentials: {
      async verifyPassword({ actorId, password }) {
        const response = await postInternal(
          `/internal/actors/${encodeURIComponent(actorId)}/verify-password`,
          { password },
        );
        const payload: unknown = await response.json().catch(() => null);
        const parsed = verifyPasswordResponseSchema.safeParse(payload);
        if (!parsed.success) {
          throw new AuthInternalServiceError({
            code: "auth.internal_unavailable",
            message: "Invalid verify-password response from auth service",
          });
        }
        return parsed.data.verified;
      },
    },
    sessions: {
      async revokeAll(actorId) {
        await postInternal(`/internal/actors/${encodeURIComponent(actorId)}/sessions/revoke`);
      },
    },
    identityEraser: {
      async eraseIdentity(actorId) {
        await postInternal(`/internal/actors/${encodeURIComponent(actorId)}/erase-identity`);
      },
    },
  };
}

/**
 * Direct Bearer session verifier for native clients talking to `apps/api` without
 * hopping through `apps/web` (Cloudflare Workers). Calls the service-authenticated
 * `POST /internal/sessions/resolve` on `apps/auth` over the private network, so every
 * mobile client does not share the single per-IP quota Better Auth keeps for the API's
 * address; the API rate limits direct clients itself (ADR-0034).
 */
export function createHttpBearerSessionVerifier(input: {
  readonly baseUrl: string;
  readonly internalSecret: string;
  readonly fetcher?: typeof fetch;
  readonly timeoutMs?: number;
}): BearerSessionVerifier {
  const target = new URL("/internal/sessions/resolve", input.baseUrl);
  const fetcher = input.fetcher ?? fetch;
  const timeoutMs = input.timeoutMs ?? AUTH_INTERNAL_TIMEOUT_MS;

  return async (token: string): Promise<ActorId | null> => {
    let response: Response;
    try {
      response = await fetcher(target, {
        method: "POST",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${input.internalSecret}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ token }),
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw new AuthInternalServiceError({
        code: "auth.internal_unavailable",
        message: "Auth session verification request failed",
      });
    }

    // A 401 here means the service secret was refused, not the user's token: fail closed
    // as unavailable instead of answering as if the user were signed out.
    if (!response.ok) {
      throw new AuthInternalServiceError({
        code: "auth.internal_unavailable",
        message: `Auth session verification returned HTTP ${response.status}`,
      });
    }

    const payload: unknown = await response.json().catch(() => null);
    const parsed = resolveSessionResponseSchema.safeParse(payload);
    if (!parsed.success) {
      throw new AuthInternalServiceError({
        code: "auth.internal_unavailable",
        message: "Invalid session resolution response from auth service",
      });
    }
    return parsed.data.actorId ? asActorId(parsed.data.actorId) : null;
  };
}

/** Fail-closed placeholder when Postgres is enabled without `FUTROB_AUTH_BASE_URL` / `AUTH_INTERNAL_SECRET`. */
export function createUnconfiguredAuthInternalAdapters(): AuthInternalAdapters {
  const fail = async (): Promise<never> => {
    throw new AuthInternalServiceError({
      code: "auth.internal_unconfigured",
      message: "FUTROB_AUTH_BASE_URL and AUTH_INTERNAL_SECRET are required for auth operations",
    });
  };
  return {
    credentials: { verifyPassword: fail },
    sessions: { revokeAll: fail },
    identityEraser: { eraseIdentity: fail },
  };
}
