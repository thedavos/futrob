import { RATE_LIMIT_POLICY } from "@futrob/api-contracts";
import { asActorId } from "@futrob/shared-kernel";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vite-plus/test";
import {
  createDirectBearerRateLimitMiddleware,
  resolveDirectBearerClientIp,
} from "./direct-rate-limit.ts";
import { createServiceAuthMiddleware, type ServiceAuthVariables } from "./service-auth.ts";

describe("createDirectBearerRateLimitMiddleware", () => {
  it("skips rate limiting for BFF-authenticated traffic to avoid double counting", async () => {
    const check = vi.fn();
    const app = new Hono<{ Variables: ServiceAuthVariables }>();
    app.use("/search", createServiceAuthMiddleware("bff-secret"));
    app.use(
      "/search",
      createDirectBearerRateLimitMiddleware(RATE_LIMIT_POLICY.eaClubSearch, {
        rateLimits: { check },
        trustedIpHeader: "x-real-ip",
      }),
    );
    app.get("/search", (c) => c.json({ ok: true }));

    const response = await app.request("/search", {
      headers: { authorization: "Bearer bff-secret", "x-futrob-actor-id": "actor-1" },
    });
    expect(response.status).toBe(200);
    expect(check).not.toHaveBeenCalled();
  });

  it("enforces rate limits on direct Bearer traffic and returns 429 with Retry-After", async () => {
    const check = vi
      .fn()
      .mockResolvedValueOnce({ outcome: "allowed" })
      .mockResolvedValueOnce({ outcome: "limited", limitedBy: "actor", retryAfterSeconds: 42 });

    const app = new Hono<{ Variables: ServiceAuthVariables }>();
    app.use(
      "/search",
      createServiceAuthMiddleware("bff-secret", {
        verifyBearerSession: async () => asActorId("actor-mobile"),
      }),
    );
    app.use(
      "/search",
      createDirectBearerRateLimitMiddleware(RATE_LIMIT_POLICY.eaClubSearch, {
        rateLimits: { check },
        trustedIpHeader: "x-real-ip",
      }),
    );
    app.get("/search", (c) => c.json({ ok: true }));

    const allowed = await app.request("/search", {
      headers: { authorization: "Bearer mobile-tok", "x-real-ip": "203.0.113.5" },
    });
    expect(allowed.status).toBe(200);
    expect(check).toHaveBeenCalledWith({
      policy: RATE_LIMIT_POLICY.eaClubSearch,
      actorId: "actor-mobile",
      clientIp: "203.0.113.5",
    });

    const limited = await app.request("/search", {
      headers: { authorization: "Bearer mobile-tok", "x-real-ip": "203.0.113.5" },
    });
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("42");
    await expect(limited.json()).resolves.toMatchObject({
      code: "api.rate_limited",
      retryAfterSeconds: 42,
    });
  });

  it("fails closed with 503 when direct Bearer has no IP or no rate limiter", async () => {
    const app = new Hono<{ Variables: ServiceAuthVariables }>();
    app.use(
      "/search",
      createServiceAuthMiddleware("bff-secret", {
        verifyBearerSession: async () => asActorId("actor-mobile"),
      }),
    );
    app.use(
      "/search",
      createDirectBearerRateLimitMiddleware(RATE_LIMIT_POLICY.eaClubSearch, {
        rateLimits: null,
        trustedIpHeader: "x-real-ip",
      }),
    );
    app.get("/search", (c) => c.json({ ok: true }));

    const response = await app.request("/search", {
      headers: { authorization: "Bearer mobile-tok", "x-real-ip": "203.0.113.5" },
    });
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({ code: "api.rate_limit_unavailable" });
  });

  it("resolves the last hop of the trusted IP header or falls back to the TCP peer", () => {
    expect(
      resolveDirectBearerClientIp(
        new Headers({ "x-forwarded-for": "198.51.100.1, 203.0.113.9" }),
        "10.0.0.1",
        "x-forwarded-for",
      ),
    ).toBe("203.0.113.9");
    expect(resolveDirectBearerClientIp(new Headers(), "127.0.0.1")).toBe("127.0.0.1");
    expect(resolveDirectBearerClientIp(new Headers(), "not-an-ip")).toBeUndefined();
  });
});
