import { isIP } from "node:net";
import { RATE_LIMIT_POLICY, type RateLimitPolicy } from "@futrob/api-contracts";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import type { RateLimitCheck } from "@/di/rate-limits.composition.ts";
import { apiErrorResponse } from "@/http/errors.ts";
import type { ServiceAuthVariables } from "./service-auth.ts";

const nodeEnvSocketSchema = z.object({
  incoming: z.object({
    socket: z.object({
      remoteAddress: z.string().optional(),
    }),
  }),
});

/**
 * Actor-scoped routes that enforce rate limits in `apps/web` BFF (ADR-0034).
 * When a native client calls `apps/api` directly via user Bearer token
 * (`authMode === "direct-bearer"`), `apps/api` enforces the same policy here;
 * BFF-authenticated requests (`authMode === "bff"`) skip it to avoid double counting.
 */
export const DIRECT_BEARER_ROUTE_RATE_LIMITS: ReadonlyMap<string, RateLimitPolicy> = new Map([
  ["post /competitions/invitations/accept", RATE_LIMIT_POLICY.invitationAccept],
  ["post /entry-invitations/{invitationId}/accept", RATE_LIMIT_POLICY.invitationAccept],
  ["post /entry-invitations/links/{code}/accept", RATE_LIMIT_POLICY.invitationAccept],
  ["get /entry-invitations/links/{code}", RATE_LIMIT_POLICY.invitationPreview],
  ["get /game-data/clubs/search", RATE_LIMIT_POLICY.eaClubSearch],
  ["post /identity/onboarding/invitation/preview", RATE_LIMIT_POLICY.invitationPreview],
  ["post /identity/onboarding/invitation", RATE_LIMIT_POLICY.invitationAccept],
  ["post /invitations/accept", RATE_LIMIT_POLICY.invitationAccept],
  ["post /invitations/preview", RATE_LIMIT_POLICY.invitationPreview],
  [
    "get /organizations/{organizationId}/competitions/{competitionId}/entry-invitations/candidates",
    RATE_LIMIT_POLICY.playerSearch,
  ],
  ["post /organizations/invitations/accept", RATE_LIMIT_POLICY.invitationAccept],
  ["get /players/me/game-profile", RATE_LIMIT_POLICY.eaClubSearch],
  ["get /players/me/insights", RATE_LIMIT_POLICY.playerInsights],
  ["get /players/me/insights/card", RATE_LIMIT_POLICY.playerInsights],
  ["get /players/me/insights/teammates/{teammateId}", RATE_LIMIT_POLICY.playerInsights],
  ["get /players/me/recent-matches", RATE_LIMIT_POLICY.eaClubSearch],
  [
    "get /players/me/recent-matches/{providerKey}/{externalMatchId}",
    RATE_LIMIT_POLICY.eaClubSearch,
  ],
  ["post /roster-invitations/{invitationId}/respond", RATE_LIMIT_POLICY.invitationAccept],
  ["post /roster-invitations/accept", RATE_LIMIT_POLICY.invitationAccept],
]);

export interface DirectRateLimitOptions {
  readonly rateLimits: RateLimitCheck | null;
  readonly trustedIpHeader?: string;
  readonly bypassInDevelopment?: boolean;
}

function validIp(value: string | null | undefined): string | undefined {
  const ip = value?.trim();
  return ip && isIP(ip) !== 0 ? ip : undefined;
}

export function resolveDirectBearerClientIp(
  headers: Headers,
  peerAddress: string | undefined,
  trustedIpHeader?: string,
): string | undefined {
  if (trustedIpHeader) {
    const hops = headers.get(trustedIpHeader)?.split(",") ?? [];
    return validIp(hops.at(-1));
  }
  return validIp(peerAddress);
}

/**
 * Enforces rate limits for direct native Bearer calls on actor-scoped routes.
 * Fails closed (503) when the limiter or client IP is unavailable outside development.
 */
export function createDirectBearerRateLimitMiddleware(
  policy: RateLimitPolicy,
  options: DirectRateLimitOptions,
) {
  return createMiddleware<{ Variables: ServiceAuthVariables }>(async (c, next) => {
    if (c.get("authMode") !== "direct-bearer" || options.bypassInDevelopment) {
      await next();
      return;
    }

    const peerAddress = nodeEnvSocketSchema.safeParse(c.env).data?.incoming.socket.remoteAddress;
    const clientIp = resolveDirectBearerClientIp(
      c.req.raw.headers,
      peerAddress,
      options.trustedIpHeader,
    );
    if (!options.rateLimits || !clientIp) {
      return apiErrorResponse(503, {
        code: "api.rate_limit_unavailable",
        messageKey: "errors.api.rate_limit_unavailable",
      });
    }

    let decision: Awaited<ReturnType<RateLimitCheck["check"]>>;
    try {
      decision = await options.rateLimits.check({
        policy,
        actorId: c.get("actorId"),
        clientIp,
      });
    } catch {
      return apiErrorResponse(503, {
        code: "api.rate_limit_unavailable",
        messageKey: "errors.api.rate_limit_unavailable",
      });
    }

    if (decision.outcome === "limited") {
      const response = apiErrorResponse(429, {
        code: "api.rate_limited",
        messageKey: "errors.api.rate_limited",
        retryAfterSeconds: decision.retryAfterSeconds,
      });
      response.headers.set("Retry-After", String(decision.retryAfterSeconds));
      return response;
    }

    await next();
  });
}
