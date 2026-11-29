import { asActorId, type ActorId } from "@futrob/shared-kernel";
import { AuthServiceMisconfiguredError, AuthUnauthenticatedError } from "./auth-errors.ts";
import { fetchAuthSession, type AuthServiceBinding } from "./auth-proxy.ts";

export interface AuthenticatedRequestSession {
  readonly actorId: ActorId;
  readonly userName: string | null;
}

/**
 * Resolve the authenticated Futrob actor and display name for one server
 * request in a single `get-session` round trip. `apps/auth` provisions actors
 * and returns `actorId` from `get-session` (ADR-0021); web never reads identity
 * tables.
 */
export async function resolveAuthenticatedRequestSession(input: {
  readonly authService: AuthServiceBinding | undefined;
  readonly request: Request;
}): Promise<AuthenticatedRequestSession> {
  if (!input.authService) {
    throw new AuthServiceMisconfiguredError({
      code: "auth.misconfigured",
      message: "FUTROB_AUTH_BASE_URL and AUTH_PROXY_SECRET are required",
    });
  }

  const session = await fetchAuthSession(input.request, input.authService);
  if (!session) {
    throw new AuthUnauthenticatedError();
  }
  return {
    actorId: asActorId(session.actorId),
    userName: session.userName,
  };
}

/**
 * Resolve the authenticated Futrob actor for one server request.
 */
export async function resolveAuthenticatedRequestActor(input: {
  readonly authService: AuthServiceBinding | undefined;
  readonly request: Request;
}): Promise<ActorId> {
  const session = await resolveAuthenticatedRequestSession(input);
  return session.actorId;
}
