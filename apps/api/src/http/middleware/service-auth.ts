import { createHash, timingSafeEqual } from "node:crypto";
import { createMiddleware } from "hono/factory";
import { asActorId, type ActorId } from "@futrob/shared-kernel";
import { apiErrorResponse } from "@/http/errors.ts";

export const ACTOR_ID_HEADER = "x-futrob-actor-id";

/** Resolves a user session Bearer token directly against `apps/auth` over the private network. */
export type BearerSessionVerifier = (token: string) => Promise<ActorId | null>;

export type ServiceAuthMode = "bff" | "direct-bearer";

export type ServiceAuthVariables = {
  actorId: ActorId;
  authMode: ServiceAuthMode;
};

export interface ServiceAuthOptions {
  /**
   * Optional user-session verifier against `apps/auth` over the private network.
   * Allows native clients (apps/mobile) to present their Better Auth Bearer token
   * directly to `apps/api` without hopping through `apps/web` (Cloudflare Workers).
   * `X-Futrob-Actor-Id` is never trusted on this path.
   */
  readonly verifyBearerSession?: BearerSessionVerifier;
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

function isValidBearerSecret(authorization: string | undefined, secret: string): boolean {
  if (!authorization || !secret) return false;
  return timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`));
}

function extractBearerToken(authorization: string | undefined): string | null {
  if (!authorization) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authorization.trim());
  return match?.[1] ?? null;
}

/**
 * Trust boundary for actor-scoped `/api/v1/*` calls:
 * 1. Web BFF: `Authorization: Bearer <BFF_SERVICE_SECRET>` + `X-Futrob-Actor-Id`.
 * 2. Direct native client (when configured): `Authorization: Bearer <sessionToken>`
 *    verified against `apps/auth` (`X-Futrob-Actor-Id` ignored).
 */
export function createServiceAuthMiddleware(
  bffServiceSecret: string,
  options: ServiceAuthOptions = {},
) {
  return createMiddleware<{ Variables: ServiceAuthVariables }>(async (c, next) => {
    // Avoid duplicate auth checks (and duplicate `get-session` round trips) when a param
    // route like `/organizations/:id` overlaps a literal route like `/organizations/mine`.
    if (c.get("authMode")) {
      await next();
      return;
    }

    if (!bffServiceSecret && !options.verifyBearerSession) {
      return apiErrorResponse(503, {
        code: "api.service_auth_unconfigured",
        messageKey: "errors.api.service_auth_unconfigured",
      });
    }

    const authorization = c.req.header("authorization");
    if (bffServiceSecret && isValidBearerSecret(authorization, bffServiceSecret)) {
      const actorHeader = c.req.header(ACTOR_ID_HEADER)?.trim();
      if (!actorHeader) {
        return apiErrorResponse(401, {
          code: "api.missing_actor",
          messageKey: "errors.api.missing_actor",
        });
      }
      c.set("actorId", asActorId(actorHeader));
      c.set("authMode", "bff");
      await next();
      return;
    }

    if (options.verifyBearerSession) {
      const token = extractBearerToken(authorization);
      if (token) {
        let actorId: ActorId | null;
        try {
          actorId = await options.verifyBearerSession(token);
        } catch {
          return apiErrorResponse(503, {
            code: "api.auth_unavailable",
            messageKey: "errors.api.auth_unavailable",
          });
        }
        if (actorId) {
          c.set("actorId", actorId);
          c.set("authMode", "direct-bearer");
          await next();
          return;
        }
      }
    }

    return apiErrorResponse(401, {
      code: "api.unauthorized",
      messageKey: "errors.api.unauthorized",
    });
  });
}

export function createInternalJobAuthMiddleware(secret: string) {
  return createMiddleware(async (c, next) => {
    if (!secret) {
      return apiErrorResponse(503, {
        code: "api.service_auth_unconfigured",
        messageKey: "errors.api.service_auth_unconfigured",
      });
    }
    if (!isValidBearerSecret(c.req.header("authorization"), secret)) {
      return apiErrorResponse(401, {
        code: "api.unauthorized",
        messageKey: "errors.api.unauthorized",
      });
    }
    await next();
  });
}
