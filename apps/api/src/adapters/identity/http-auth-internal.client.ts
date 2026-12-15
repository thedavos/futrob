import type {
  ActorIdentityEraserPort,
  ActorSessionsPort,
  CredentialVerifierPort,
  SessionRevocationFeedPort,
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
  // Sent by apps/auth since #407; an older auth omits them and its answers are not cached.
  userId: z.string().min(1).optional(),
  expiresAt: z.iso.datetime({ offset: true }).optional(),
});

/** A direct Bearer session as `apps/auth` resolves it (#407). */
export interface ResolvedBearerSession {
  readonly actorId: ActorId | null;
  readonly userId?: string;
  readonly expiresAt?: Date;
}

export type BearerSessionResolver = (token: string) => Promise<ResolvedBearerSession>;

const revocationFeedResponseSchema = z.object({
  serverTime: z.iso.datetime({ offset: true }),
  revocations: z.array(
    z.object({ userId: z.string().min(1), revokedAt: z.iso.datetime({ offset: true }) }),
  ),
  truncated: z.boolean(),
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
 * Direct Bearer session resolver for native clients talking to `apps/api` without
 * hopping through `apps/web` (Cloudflare Workers). Calls the service-authenticated
 * `POST /internal/sessions/resolve` on `apps/auth` over the private network, so every
 * mobile client does not share the single per-IP quota Better Auth keeps for the API's
 * address; the API rate limits direct clients itself (ADR-0034).
 */
export function createHttpBearerSessionResolver(input: {
  readonly baseUrl: string;
  readonly internalSecret: string;
  readonly fetcher?: typeof fetch;
  readonly timeoutMs?: number;
}): BearerSessionResolver {
  const target = new URL("/internal/sessions/resolve", input.baseUrl);
  const fetcher = input.fetcher ?? fetch;
  const timeoutMs = input.timeoutMs ?? AUTH_INTERNAL_TIMEOUT_MS;

  return async (token: string): Promise<ResolvedBearerSession> => {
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
    const { actorId, userId, expiresAt } = parsed.data;
    return {
      actorId: actorId ? asActorId(actorId) : null,
      userId,
      expiresAt: expiresAt ? new Date(expiresAt) : undefined,
    };
  };
}

/** The uncached verifier: every call asks `apps/auth`. */
export function createHttpBearerSessionVerifier(
  input: Parameters<typeof createHttpBearerSessionResolver>[0],
): BearerSessionVerifier {
  const resolve = createHttpBearerSessionResolver(input);
  return async (token) => (await resolve(token)).actorId;
}

/** `GET /internal/sessions/revocations` on `apps/auth`, read by the Bearer session cache (#407). */
export function createHttpSessionRevocationFeed(input: {
  readonly baseUrl: string;
  readonly internalSecret: string;
  readonly fetcher?: typeof fetch;
  readonly timeoutMs?: number;
}): SessionRevocationFeedPort {
  const fetcher = input.fetcher ?? fetch;
  const timeoutMs = input.timeoutMs ?? AUTH_INTERNAL_TIMEOUT_MS;
  return {
    async read(since) {
      const target = new URL("/internal/sessions/revocations", input.baseUrl);
      if (since) target.searchParams.set("since", since.toISOString());
      const unavailable = (message: string) =>
        new AuthInternalServiceError({ code: "auth.internal_unavailable", message });
      let response: Response;
      try {
        response = await fetcher(target, {
          method: "GET",
          headers: { Accept: "application/json", Authorization: `Bearer ${input.internalSecret}` },
          redirect: "manual",
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch {
        throw unavailable("Session revocation feed request failed");
      }
      if (!response.ok) {
        throw unavailable(`Session revocation feed returned HTTP ${response.status}`);
      }
      const feed = revocationFeedResponseSchema.safeParse(await response.json().catch(() => null));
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
