import { asActorId } from "@futrob/shared-kernel";
import { SESSION_CACHE_SYNC_INTERVAL_MS, SESSION_CACHE_TTL_MS } from "@futrob/identity";
import { describe, expect, it } from "vite-plus/test";
import { createAuthIntegrationFromEnv } from "@/di/auth-internal.composition.ts";
import { bearerTokenFingerprint } from "./cached-bearer-session-verifier.ts";
import {
  AuthInternalServiceError,
  createHttpSessionRevocationFeed,
} from "./http-auth-internal.client.ts";

const START = Date.parse("2026-12-15T10:00:00.000Z");
const SECRET = "shared-auth-internal-secret-32-chars";

/**
 * `apps/auth` as several API replicas reach it: live sessions by token, the revocation log the
 * `auth_sessions` triggers fill, and counters of each internal call.
 */
function fakeAuth() {
  let now = START;
  const sessions = new Map<string, { actorId: string; userId: string } | { legacy: string }>();
  const revocations: { userId: string; revokedAt: string }[] = [];
  const calls = { resolve: 0, revocations: 0, revokeAll: 0 };
  let feedDown = false;
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (new Headers(init?.headers).get("authorization") !== `Bearer ${SECRET}`) {
      return new Response(null, { status: 401 });
    }
    if (url.pathname === "/internal/sessions/resolve") {
      calls.resolve += 1;
      const { token } = JSON.parse(String(init?.body)) as { token: string };
      const session = sessions.get(token);
      if (!session) return Response.json({ actorId: null });
      if ("legacy" in session) return Response.json({ actorId: session.legacy });
      return Response.json({
        ...session,
        expiresAt: new Date(START + 30 * 24 * 3_600_000).toISOString(),
      });
    }
    if (url.pathname === "/internal/sessions/revocations") {
      calls.revocations += 1;
      if (feedDown) return new Response(null, { status: 503 });
      const since = url.searchParams.get("since");
      const from = since ? Date.parse(since) - 30_000 : now - 120_000;
      return Response.json({
        serverTime: new Date(now).toISOString(),
        revocations: revocations.filter((row) => Date.parse(row.revokedAt) > from),
        truncated: false,
      });
    }
    if (url.pathname.endsWith("/sessions/revoke")) {
      calls.revokeAll += 1;
      return Response.json({ ok: true });
    }
    return new Response(null, { status: 404 });
  };
  return {
    fetcher,
    calls,
    clock: { now: () => new Date(now) },
    advance(ms: number) {
      now += ms;
    },
    signIn(token: string, actorId: string) {
      sessions.set(token, { actorId, userId: `user-${actorId}` });
    },
    signInLegacy(token: string, actorId: string) {
      sessions.set(token, { legacy: actorId });
    },
    /** What the auth_sessions trigger does when a session row is deleted. */
    revoke(token: string) {
      const session = sessions.get(token);
      sessions.delete(token);
      if (session && "userId" in session) {
        revocations.push({ userId: session.userId, revokedAt: new Date(now).toISOString() });
      }
    },
    setFeedDown(value: boolean) {
      feedDown = value;
    },
  };
}

function replica(auth: ReturnType<typeof fakeAuth>) {
  const integration = createAuthIntegrationFromEnv(
    { futrobAuthBaseUrl: "http://auth.internal:8788", authInternalSecret: SECRET },
    auth.fetcher,
    auth.clock,
  );
  if (!integration.verifyBearerSession || !integration.authInternal) {
    throw new Error("auth integration not configured");
  }
  return { verify: integration.verifyBearerSession, authInternal: integration.authInternal };
}

describe("cached Bearer session verification (#407)", () => {
  it("asks apps/auth once for a burst of requests with the same token, then again after the TTL", async () => {
    const auth = fakeAuth();
    auth.signIn("token-a", "actor-a");
    const api = replica(auth);

    for (let i = 0; i < 5; i += 1) {
      expect(await api.verify("token-a")).toBe("actor-a");
      auth.advance(1_000);
    }
    expect(auth.calls.resolve).toBe(1);

    auth.advance(SESSION_CACHE_TTL_MS);
    await api.verify("token-a");
    expect(auth.calls.resolve).toBe(2);
  });

  it("keeps tokens apart and never caches an unknown one", async () => {
    const auth = fakeAuth();
    auth.signIn("token-a", "actor-a");
    auth.signIn("token-b", "actor-b");
    const api = replica(auth);

    expect(await api.verify("token-a")).toBe("actor-a");
    expect(await api.verify("token-b")).toBe("actor-b");
    expect(await api.verify("forged")).toBeNull();
    expect(await api.verify("forged")).toBeNull();
    expect(auth.calls.resolve).toBe(4);
    expect(bearerTokenFingerprint("token-a")).not.toContain("token-a");
  });

  it("stops accepting a token on every replica once auth records its revocation", async () => {
    const auth = fakeAuth();
    auth.signIn("token-a", "actor-a");
    const [first, second] = [replica(auth), replica(auth)];
    await first.verify("token-a");
    await second.verify("token-a");
    auth.advance(1_000);
    expect(await second.verify("token-a")).toBe("actor-a");

    auth.revoke("token-a"); // sign-out on the device, straight against apps/auth
    auth.advance(SESSION_CACHE_SYNC_INTERVAL_MS);

    expect(await first.verify("token-a")).toBeNull();
    expect(await second.verify("token-a")).toBeNull();
  });

  it("forgets an actor at once when this replica revokes its sessions", async () => {
    const auth = fakeAuth();
    auth.signIn("token-a", "actor-a");
    const api = replica(auth);
    await api.verify("token-a");

    await api.authInternal.sessions.revokeAll(asActorId("actor-a"));
    auth.revoke("token-a");

    expect(await api.verify("token-a")).toBeNull();
    expect(auth.calls.revokeAll).toBe(1);
  });

  it("falls back to apps/auth on every request while the revocation feed is down", async () => {
    const auth = fakeAuth();
    auth.signIn("token-a", "actor-a");
    const api = replica(auth);
    await api.verify("token-a");
    auth.setFeedDown(true);
    auth.advance(1_000);

    await api.verify("token-a");
    await api.verify("token-a");
    expect(auth.calls.resolve).toBe(3);
    // One failed feed read, then straight to auth until the sync interval passes.
    expect(auth.calls.revocations).toBe(1);
  });

  it("reports an unreadable revocation feed as auth.internal_unavailable", async () => {
    const auth = fakeAuth();
    auth.setFeedDown(true);
    const feed = createHttpSessionRevocationFeed({
      baseUrl: "http://auth.internal:8788",
      internalSecret: SECRET,
      fetcher: auth.fetcher,
    });
    await expect(feed.read(null)).rejects.toBeInstanceOf(AuthInternalServiceError);
    await expect(feed.read(null)).rejects.toMatchObject({ code: "auth.internal_unavailable" });
  });

  it("does not cache an answer from an auth that predates userId and expiresAt", async () => {
    const auth = fakeAuth();
    auth.signInLegacy("token-a", "actor-a");
    const api = replica(auth);

    expect(await api.verify("token-a")).toBe("actor-a");
    expect(await api.verify("token-a")).toBe("actor-a");
    expect(auth.calls.resolve).toBe(2);
  });
});
