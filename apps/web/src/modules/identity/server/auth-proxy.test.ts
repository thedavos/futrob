import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { PositiveSessionCache, SESSION_CACHE_SYNC_INTERVAL_MS } from "@futrob/identity";
import { AuthServiceUnavailableError } from "./auth-errors.ts";
import { createAuthRevocationFeed, type WebCachedSession } from "./session-cache.ts";
import {
  authServiceFromBindings,
  buildAuthProxyHeaders,
  buildAuthProxyTarget,
  buildAuthSessionHeaders,
  createHttpAuthService,
  fetchAuthSession,
  fetchAuthSessionActorId,
  forwardAuthRequest,
  isAuthApiPath,
  proxyAuthRequest,
  type AuthServiceBinding,
} from "./auth-proxy.ts";

describe("auth proxy", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("only builds targets under /api/auth", () => {
    expect(isAuthApiPath("/api/auth")).toBe(true);
    expect(isAuthApiPath("/api/auth/sign-in/email")).toBe(true);
    expect(isAuthApiPath("/api/v1/identity/onboarding")).toBe(false);
    expect(
      buildAuthProxyTarget(new URL("http://localhost:3000/api/auth/sign-in/email?next=1")),
    ).toBe("https://futrob-auth.internal/api/auth/sign-in/email?next=1");
    expect(
      buildAuthProxyTarget(new URL("http://localhost:3000/api/v1/players/me")),
    ).toBeUndefined();
  });

  it("strips spoofable proxy headers and forwards Cloudflare's client IP to auth", () => {
    const incoming = new URL("https://futrob.app/api/auth/sign-in/email");
    const request = new Request(incoming, {
      method: "POST",
      headers: {
        cookie: "better-auth.session_token=abc",
        authorization: "Bearer tok",
        host: "futrob.app",
        connection: "keep-alive",
        "cf-connecting-ip": "1.2.3.4",
        "x-forwarded-for": "6.6.6.6",
        "x-real-ip": "6.6.6.6",
        "x-futrob-client-ip": "6.6.6.6",
        "x-futrob-proxy-secret": "guess",
      },
    });

    const headers = buildAuthProxyHeaders(request, incoming);
    expect(headers.get("cookie")).toBe("better-auth.session_token=abc");
    expect(headers.get("authorization")).toBe("Bearer tok");
    expect(headers.get("host")).toBeNull();
    expect(headers.get("connection")).toBeNull();
    expect(headers.get("cf-connecting-ip")).toBeNull();
    expect(headers.get("x-forwarded-for")).toBeNull();
    expect(headers.get("x-real-ip")).toBeNull();
    expect(headers.get("x-futrob-client-ip")).toBe("1.2.3.4");
    expect(headers.get("x-futrob-proxy-secret")).toBeNull();
    expect(headers.get("x-forwarded-host")).toBe("futrob.app");
    expect(headers.get("x-forwarded-proto")).toBe("https");
  });

  it("does not forward a client-supplied IP when Cloudflare omitted the client IP", () => {
    const incoming = new URL("https://futrob.app/api/auth/sign-in/email");
    const headers = buildAuthProxyHeaders(
      new Request(incoming, {
        headers: {
          "x-real-ip": "6.6.6.6",
          "x-forwarded-for": "6.6.6.6",
          "x-futrob-client-ip": "6.6.6.6",
        },
      }),
      incoming,
    );

    expect(headers.get("x-futrob-client-ip")).toBeNull();
    expect(headers.get("cf-connecting-ip")).toBeNull();
    expect(headers.get("x-real-ip")).toBeNull();
    expect(headers.get("x-forwarded-for")).toBeNull();
  });

  it("drops entity headers when looking up the session from a POST BFF request", () => {
    const incoming = new URL("http://localhost:3000/api/v1/players/me/external-club");
    const headers = buildAuthSessionHeaders(
      new Request(incoming, {
        method: "POST",
        headers: {
          cookie: "better-auth.session_token=abc",
          "content-type": "application/json",
          "content-length": "120",
          "content-encoding": "identity",
        },
        body: JSON.stringify({ name: "White Lions" }),
      }),
      incoming,
    );

    expect(headers.get("cookie")).toBe("better-auth.session_token=abc");
    expect(headers.get("content-type")).toBeNull();
    expect(headers.get("content-length")).toBeNull();
    expect(headers.get("content-encoding")).toBeNull();
    expect(headers.get("x-forwarded-host")).toBe("localhost:3000");
  });

  it("strips hop-by-hop headers from the upstream response", async () => {
    const authService: AuthServiceBinding = {
      fetch: vi.fn(
        async () =>
          new Response("ok", {
            status: 200,
            headers: {
              "set-cookie": "better-auth.session_token=abc; Path=/",
              connection: "keep-alive",
              "transfer-encoding": "chunked",
              "cf-ray": "abc",
            },
          }),
      ),
    };

    const response = await proxyAuthRequest(
      new Request("http://localhost:3000/api/auth/get-session"),
      authService,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain("better-auth.session_token=abc");
    expect(response.headers.get("connection")).toBeNull();
    expect(response.headers.get("transfer-encoding")).toBeNull();
    expect(response.headers.get("cf-ray")).toBeNull();
  });

  it("forwards path, query, and a buffered body through the auth service", async () => {
    const fetchMock = vi.fn<AuthServiceBinding["fetch"]>(
      async () => new Response("ok", { status: 200 }),
    );
    const authService: AuthServiceBinding = { fetch: fetchMock };

    await proxyAuthRequest(
      new Request("http://localhost:3000/api/auth/sign-in/email?next=1", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "cf-connecting-ip": "1.2.3.4",
        },
        body: JSON.stringify({ email: "a@b.co" }),
      }),
      authService,
    );

    expect(fetchMock).toHaveBeenCalledOnce();
    const proxiedRequest = fetchMock.mock.calls[0]?.[0];
    expect(proxiedRequest?.url).toBe("https://futrob-auth.internal/api/auth/sign-in/email?next=1");
    expect(proxiedRequest?.method).toBe("POST");
    expect(proxiedRequest?.redirect).toBe("manual");
    expect(proxiedRequest?.body).toBeDefined();
    expect(proxiedRequest?.headers.get("x-futrob-client-ip")).toBe("1.2.3.4");
  });

  it("sends auth requests to FUTROB_AUTH_BASE_URL with the proxy secret", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => new Response("ok"));
    const authService = createHttpAuthService({
      baseUrl: "https://auth.futrob.test",
      proxySecret: "proxy-secret",
      fetcher,
    });

    await proxyAuthRequest(
      new Request("https://futrob.app/api/auth/sign-in/email?next=1", {
        method: "POST",
        headers: { "content-type": "application/json", "cf-connecting-ip": "1.2.3.4" },
        body: JSON.stringify({ email: "a@b.co" }),
      }),
      authService,
    );

    const sent = fetcher.mock.calls[0]?.[0] as Request;
    expect(sent.url).toBe("https://auth.futrob.test/api/auth/sign-in/email?next=1");
    expect(sent.method).toBe("POST");
    expect(sent.redirect).toBe("manual");
    expect(sent.headers.get("x-futrob-proxy-secret")).toBe("proxy-secret");
    expect(sent.headers.get("x-futrob-client-ip")).toBe("1.2.3.4");
    expect(await sent.json()).toEqual({ email: "a@b.co" });
  });

  it("has no auth service until both the base URL and the proxy secret are set", () => {
    expect(authServiceFromBindings({})).toBeUndefined();
    expect(authServiceFromBindings({ FUTROB_AUTH_BASE_URL: "https://auth.futrob.test" })).toBe(
      undefined,
    );
    expect(
      authServiceFromBindings({
        FUTROB_AUTH_BASE_URL: "https://auth.futrob.test",
        AUTH_PROXY_SECRET: "proxy-secret",
      }),
    ).toBeDefined();
  });

  it("returns 404 when the inbound path is outside /api/auth", async () => {
    const fetchMock = vi.fn<AuthServiceBinding["fetch"]>();
    const response = await proxyAuthRequest(
      new Request("http://localhost:3000/api/v1/players/me"),
      { fetch: fetchMock },
    );

    expect(response.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 503 when the service binding is missing", async () => {
    const response = await forwardAuthRequest(
      new Request("http://localhost:3000/api/auth/get-session"),
      undefined,
    );
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      code: "auth.misconfigured",
      messageKey: "errors.auth.misconfigured",
    });
  });

  it("returns 502 when the service binding throws", async () => {
    const response = await forwardAuthRequest(
      new Request("http://localhost:3000/api/auth/get-session"),
      {
        fetch: vi.fn(async () => {
          throw new Error("upstream down");
        }),
      },
    );
    expect(response.status).toBe(502);
  });

  it("maps an aborted upstream fetch to 502", async () => {
    const response = await forwardAuthRequest(
      new Request("http://localhost:3000/api/auth/get-session"),
      {
        fetch: vi.fn((proxiedRequest: Request) => {
          return new Promise<Response>((_resolve, reject) => {
            proxiedRequest.signal.addEventListener("abort", () => {
              reject(proxiedRequest.signal.reason ?? new Error("aborted"));
            });
          });
        }),
      },
      1,
    );
    expect(response.status).toBe(502);
  });
});

describe("fetchAuthSessionActorId", () => {
  it("returns the actor id from the auth service get-session", async () => {
    const fetchMock = vi.fn<AuthServiceBinding["fetch"]>(
      async () =>
        new Response(
          JSON.stringify({
            user: { id: "user-1" },
            session: { id: "sess-1" },
            actorId: "actor-1",
          }),
          {
            status: 200,
            headers: { "content-type": "application/json" },
          },
        ),
    );

    const actorId = await fetchAuthSessionActorId(
      new Request("http://localhost:3000/api/v1/players/me/teams", {
        headers: { cookie: "better-auth.session_token=abc" },
      }),
      { fetch: fetchMock },
    );

    expect(actorId).toBe("actor-1");
    const proxied = fetchMock.mock.calls[0]?.[0];
    expect(proxied?.url).toBe("https://futrob-auth.internal/api/auth/get-session");
    expect(proxied?.method).toBe("GET");
    expect(proxied?.headers.get("cookie")).toBe("better-auth.session_token=abc");
  });

  it("does not forward POST entity headers to get-session", async () => {
    const fetchMock = vi.fn<AuthServiceBinding["fetch"]>(
      async () => new Response("null", { status: 200 }),
    );

    await fetchAuthSessionActorId(
      new Request("http://localhost:3000/api/v1/players/me/external-club", {
        method: "POST",
        headers: {
          cookie: "better-auth.session_token=abc",
          "content-type": "application/json",
          "content-length": "64",
        },
        body: JSON.stringify({
          providerKey: "ea-clubs",
          name: "White Lions",
        }),
      }),
      { fetch: fetchMock },
    );

    const proxied = fetchMock.mock.calls[0]?.[0];
    expect(proxied?.method).toBe("GET");
    expect(proxied?.headers.get("cookie")).toBe("better-auth.session_token=abc");
    expect(proxied?.headers.get("content-type")).toBeNull();
    expect(proxied?.headers.get("content-length")).toBeNull();
  });

  it("returns null when auth has no session", async () => {
    const actorId = await fetchAuthSessionActorId(
      new Request("http://localhost:3000/api/v1/players/me"),
      { fetch: async () => new Response("null", { status: 200 }) },
    );
    expect(actorId).toBeNull();
  });

  it("returns null when the session user has no provisioned actor", async () => {
    const actorId = await fetchAuthSessionActorId(
      new Request("http://localhost:3000/api/v1/players/me"),
      {
        fetch: async () =>
          new Response(JSON.stringify({ user: { id: "user-1" }, actorId: null }), { status: 200 }),
      },
    );
    expect(actorId).toBeNull();
  });

  it("throws AuthServiceUnavailableError when auth returns 500", async () => {
    await expect(
      fetchAuthSessionActorId(new Request("http://localhost:3000/api/v1/players/me"), {
        fetch: async () => new Response("nope", { status: 500 }),
      }),
    ).rejects.toBeInstanceOf(AuthServiceUnavailableError);
  });
});

describe("fetchAuthSession", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns actorId and trimmed userName from a single get-session call", async () => {
    const fetchMock = vi.fn<AuthServiceBinding["fetch"]>(
      async () =>
        new Response(
          JSON.stringify({
            user: { id: "user-1", name: "  Alex Rivera  " },
            session: { id: "sess-1" },
            actorId: "actor-1",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    );

    const session = await fetchAuthSession(
      new Request("http://localhost:3000/api/v1/organizations/org-1/roster-invitations", {
        headers: { cookie: "better-auth.session_token=abc" },
      }),
      { fetch: fetchMock },
    );

    expect(session).toEqual({ actorId: "actor-1", userName: "Alex Rivera" });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("normalizes blank or absent user names to null", async () => {
    const session = await fetchAuthSession(new Request("http://localhost:3000/api/v1/players/me"), {
      fetch: async () =>
        new Response(JSON.stringify({ user: { id: "user-1", name: "   " }, actorId: "actor-1" }), {
          status: 200,
        }),
    });
    expect(session).toEqual({ actorId: "actor-1", userName: null });
  });

  it("memoizes get-session per Request and evicts failed lookups", async () => {
    const fetchMock = vi
      .fn<AuthServiceBinding["fetch"]>()
      .mockResolvedValueOnce(new Response("boom", { status: 500 }))
      .mockResolvedValue(
        new Response(JSON.stringify({ user: { id: "user-1", name: "Alex" }, actorId: "actor-1" }), {
          status: 200,
        }),
      );
    const authService: AuthServiceBinding = { fetch: fetchMock };
    const request = new Request("http://localhost:3000/api/v1/players/me", {
      headers: { cookie: "better-auth.session_token=abc" },
    });

    await expect(fetchAuthSession(request, authService)).rejects.toBeInstanceOf(
      AuthServiceUnavailableError,
    );
    const [first, second] = await Promise.all([
      fetchAuthSession(request, authService),
      fetchAuthSession(request, authService),
    ]);
    expect(first).toEqual({ actorId: "actor-1", userName: "Alex" });
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shares one get-session call across bindings recreated from the same configuration", async () => {
    let release!: () => void;
    const upstreamReady = new Promise<void>((resolve) => (release = resolve));
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("boom", { status: 500 }))
      .mockImplementation(async () => {
        await upstreamReady;
        return Response.json({ user: { name: "Alex" }, actorId: "actor-1" });
      });
    vi.stubGlobal("fetch", fetchMock);
    const bindings = {
      FUTROB_AUTH_BASE_URL: "https://auth.futrob.test",
      AUTH_PROXY_SECRET: "proxy-secret",
    };
    const request = new Request("http://localhost:3000/api/v1/players/me");

    await expect(fetchAuthSession(request, authServiceFromBindings(bindings)!)).rejects.toThrow(
      AuthServiceUnavailableError,
    );
    const concurrent = Promise.all([
      fetchAuthSession(request, authServiceFromBindings(bindings)!),
      fetchAuthSession(request, authServiceFromBindings(bindings)!),
    ]);
    release();
    const [first, second] = await concurrent;
    const later = await fetchAuthSession(request, authServiceFromBindings(bindings)!);
    const otherSecret = await fetchAuthSession(
      request,
      authServiceFromBindings({ ...bindings, AUTH_PROXY_SECRET: "rotated-secret" })!,
    );

    expect(first).toEqual({ actorId: "actor-1", userName: "Alex" });
    expect(second).toBe(first);
    expect(later).toBe(first);
    expect(otherSecret).toEqual(first);
    // The failed call, one shared retry, and one for the other configuration.
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe("get-session through the positive session cache (#407)", () => {
  const START = Date.parse("2026-12-15T10:00:00.000Z");
  const COOKIE_A = "better-auth.session_token=token-a.sig";
  const COOKIE_B = "better-auth.session_token=token-b.sig";

  /** apps/auth for several isolates: sessions by cookie and the trigger-fed revocation log. */
  function authWithFeed() {
    let now = START;
    const sessions = new Map<string, { actorId: string; userId: string; legacy?: boolean }>([
      [COOKIE_A, { actorId: "actor-a", userId: "user-a" }],
      [COOKIE_B, { actorId: "actor-b", userId: "user-b" }],
    ]);
    const revocations: { userId: string; revokedAt: string }[] = [];
    let feedDown = false;
    const calls = { getSession: 0, signOut: 0 };
    const sessionCookie = (request: Request) =>
      (request.headers.get("cookie") ?? "")
        .split(";")
        .map((pair) => pair.trim())
        .find((pair) => pair.startsWith("better-auth.")) ?? "";
    const binding = (): AuthServiceBinding => ({
      async fetch(request) {
        const url = new URL(request.url);
        if (url.pathname === "/api/auth/get-session") {
          calls.getSession += 1;
          const session = sessions.get(sessionCookie(request));
          if (!session) return Response.json(null);
          return Response.json({
            actorId: session.actorId,
            user: { id: session.userId, name: session.actorId },
            ...(session.legacy
              ? {}
              : { session: { expiresAt: new Date(START + 86_400_000).toISOString() } }),
          });
        }
        if (url.pathname === "/api/auth/sign-out") {
          calls.signOut += 1;
          const cookie = sessionCookie(request);
          const session = sessions.get(cookie);
          sessions.delete(cookie);
          if (session)
            revocations.push({ userId: session.userId, revokedAt: new Date(now).toISOString() });
          return Response.json({ success: true });
        }
        return new Response(null, { status: 404 });
      },
    });
    const isolate = () => {
      const base = binding();
      const sessionCache = new PositiveSessionCache<WebCachedSession>({
        clock: { now: () => new Date(now) },
        feed: createAuthRevocationFeed(async (path) => {
          if (feedDown) return new Response(null, { status: 503 });
          const since = new URL(path, "https://auth.test").searchParams.get("since");
          const from = since ? Date.parse(since) - 30_000 : now - 120_000;
          return Response.json({
            serverTime: new Date(now).toISOString(),
            revocations: revocations.filter((row) => Date.parse(row.revokedAt) > from),
            truncated: false,
          });
        }),
      });
      return { ...base, sessionCache } satisfies AuthServiceBinding;
    };
    return {
      calls,
      isolate,
      advance: (ms: number) => {
        now += ms;
      },
      revokeElsewhere(cookie: string) {
        const session = sessions.get(cookie);
        sessions.delete(cookie);
        if (session)
          revocations.push({ userId: session.userId, revokedAt: new Date(now).toISOString() });
      },
      makeLegacy(cookie: string) {
        const session = sessions.get(cookie);
        if (session) sessions.set(cookie, { ...session, legacy: true });
      },
      setFeedDown(value: boolean) {
        feedDown = value;
      },
    };
  }

  const visit = (cookie?: string) =>
    new Request("https://futrob.test/api/v1/players/me", {
      headers: cookie ? { cookie: `futrob_locale=es; ${cookie}` } : {},
    });

  it("reuses a session across requests of one credential, never across credentials", async () => {
    const auth = authWithFeed();
    const worker = auth.isolate();

    expect(await fetchAuthSessionActorId(visit(COOKIE_A), worker)).toBe("actor-a");
    auth.advance(1_000);
    expect(await fetchAuthSessionActorId(visit(COOKIE_A), worker)).toBe("actor-a");
    expect(await fetchAuthSessionActorId(visit(COOKIE_B), worker)).toBe("actor-b");
    expect(auth.calls.getSession).toBe(2);

    expect(await fetchAuthSessionActorId(visit(), worker)).toBeNull();
    expect(await fetchAuthSessionActorId(visit(), worker)).toBeNull();
    expect(
      await fetchAuthSessionActorId(visit("better-auth.session_token=forged"), worker),
    ).toBeNull();
    expect(
      await fetchAuthSessionActorId(visit("better-auth.session_token=forged"), worker),
    ).toBeNull();
    expect(auth.calls.getSession).toBe(6);
  });

  it("forgets the credential at once on sign-out through this isolate, and on others via the feed", async () => {
    const auth = authWithFeed();
    const [first, second] = [auth.isolate(), auth.isolate()];
    await fetchAuthSessionActorId(visit(COOKIE_A), first);
    await fetchAuthSessionActorId(visit(COOKIE_A), second);
    auth.advance(1_000);

    const signOut = await proxyAuthRequest(
      new Request("https://futrob.test/api/auth/sign-out", {
        method: "POST",
        headers: { cookie: COOKIE_A },
      }),
      first,
    );
    expect(signOut.status).toBe(200);
    expect(await fetchAuthSessionActorId(visit(COOKIE_A), first)).toBeNull();

    auth.advance(SESSION_CACHE_SYNC_INTERVAL_MS);
    expect(await fetchAuthSessionActorId(visit(COOKIE_A), second)).toBeNull();
    // The other actor's cached session is untouched by A's sign-out.
    expect(await fetchAuthSessionActorId(visit(COOKIE_B), second)).toBe("actor-b");
  });

  it("drops a session revoked elsewhere (password reset, account deletion) within one sync", async () => {
    const auth = authWithFeed();
    const worker = auth.isolate();
    await fetchAuthSessionActorId(visit(COOKIE_A), worker);
    auth.revokeElsewhere(COOKIE_A);
    auth.advance(SESSION_CACHE_SYNC_INTERVAL_MS);
    expect(await fetchAuthSessionActorId(visit(COOKIE_A), worker)).toBeNull();
  });

  it("asks apps/auth on every request while the revocation feed is unreachable", async () => {
    const auth = authWithFeed();
    const worker = auth.isolate();
    await fetchAuthSessionActorId(visit(COOKIE_A), worker);
    auth.setFeedDown(true);
    auth.advance(1_000);
    await fetchAuthSessionActorId(visit(COOKIE_A), worker);
    await fetchAuthSessionActorId(visit(COOKIE_A), worker);
    expect(auth.calls.getSession).toBe(3);
  });

  it("does not cache a session whose expiry auth did not send", async () => {
    const auth = authWithFeed();
    auth.makeLegacy(COOKIE_A);
    const worker = auth.isolate();
    expect(await fetchAuthSessionActorId(visit(COOKIE_A), worker)).toBe("actor-a");
    expect(await fetchAuthSessionActorId(visit(COOKIE_A), worker)).toBe("actor-a");
    expect(auth.calls.getSession).toBe(2);
  });

  it("reports an unreadable revocation feed as auth.unavailable", async () => {
    for (const answer of [
      async () => new Response(null, { status: 404 }),
      async () => Response.json({ unexpected: true }),
      async () => Promise.reject(new TypeError("network down")),
    ]) {
      const read = createAuthRevocationFeed(answer).read(null);
      await expect(read).rejects.toBeInstanceOf(AuthServiceUnavailableError);
      await expect(read).rejects.toMatchObject({ code: "auth.unavailable" });
    }
  });
});
