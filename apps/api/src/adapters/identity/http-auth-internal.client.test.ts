import { asActorId } from "@futrob/shared-kernel";
import { describe, expect, it, vi } from "vite-plus/test";
import {
  AuthInternalServiceError,
  createHttpAuthInternalAdapters,
  createHttpBearerSessionVerifier,
  createUnconfiguredAuthInternalAdapters,
} from "./http-auth-internal.client.ts";

describe("createHttpAuthInternalAdapters", () => {
  it("delegates password verification, session revocation and identity erasure to apps/auth", async () => {
    const requests: { url: string; method?: string; auth?: string; body?: string }[] = [];
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = input instanceof URL ? input.href : String(input);
      const headers = new Headers(init?.headers);
      requests.push({
        url,
        method: init?.method,
        auth: headers.get("authorization") ?? undefined,
        body: typeof init?.body === "string" ? init.body : undefined,
      });
      if (url.endsWith("/verify-password")) {
        return Response.json({ verified: true });
      }
      return Response.json({ ok: true });
    });

    const adapters = createHttpAuthInternalAdapters({
      baseUrl: "http://auth.internal:8788",
      internalSecret: "shared-auth-internal-secret-32-chars",
      fetcher,
    });

    await expect(
      adapters.credentials.verifyPassword({ actorId: asActorId("actor/1"), password: "pw" }),
    ).resolves.toBe(true);
    await adapters.sessions.revokeAll(asActorId("actor/1"));
    await adapters.identityEraser.eraseIdentity(asActorId("actor/1"));

    expect(requests).toEqual([
      {
        url: "http://auth.internal:8788/internal/actors/actor%2F1/verify-password",
        method: "POST",
        auth: "Bearer shared-auth-internal-secret-32-chars",
        body: JSON.stringify({ password: "pw" }),
      },
      {
        url: "http://auth.internal:8788/internal/actors/actor%2F1/sessions/revoke",
        method: "POST",
        auth: "Bearer shared-auth-internal-secret-32-chars",
        body: undefined,
      },
      {
        url: "http://auth.internal:8788/internal/actors/actor%2F1/erase-identity",
        method: "POST",
        auth: "Bearer shared-auth-internal-secret-32-chars",
        body: undefined,
      },
    ]);
  });

  it("throws AuthInternalServiceError when apps/auth fails or returns malformed data", async () => {
    const down = createHttpAuthInternalAdapters({
      baseUrl: "http://auth.internal:8788",
      internalSecret: "secret",
      fetcher: async () => new Response("nope", { status: 503 }),
    });
    await expect(
      down.credentials.verifyPassword({ actorId: asActorId("actor-1"), password: "pw" }),
    ).rejects.toBeInstanceOf(AuthInternalServiceError);

    const malformed = createHttpAuthInternalAdapters({
      baseUrl: "http://auth.internal:8788",
      internalSecret: "secret",
      fetcher: async () => Response.json({ ok: true }),
    });
    await expect(
      malformed.credentials.verifyPassword({ actorId: asActorId("actor-1"), password: "pw" }),
    ).rejects.toBeInstanceOf(AuthInternalServiceError);
  });

  it("fails closed when unconfigured", async () => {
    const unconfigured = createUnconfiguredAuthInternalAdapters();
    await expect(
      unconfigured.credentials.verifyPassword({ actorId: asActorId("actor-1"), password: "pw" }),
    ).rejects.toMatchObject({ code: "auth.internal_unconfigured" });
    await expect(unconfigured.sessions.revokeAll(asActorId("actor-1"))).rejects.toMatchObject({
      code: "auth.internal_unconfigured",
    });
    await expect(
      unconfigured.identityEraser.eraseIdentity(asActorId("actor-1")),
    ).rejects.toMatchObject({ code: "auth.internal_unconfigured" });
  });
});

describe("createHttpBearerSessionVerifier", () => {
  it("resolves ActorId from apps/auth get-session using the user bearer token", async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json({ user: { id: "u-1" }, session: { id: "s-1" }, actorId: "actor-9" }),
    );
    const verify = createHttpBearerSessionVerifier({
      baseUrl: "http://auth.internal:8788",
      fetcher,
    });

    await expect(verify("session-token-123")).resolves.toBe("actor-9");
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url instanceof URL ? url.href : String(url)).toBe(
      "http://auth.internal:8788/api/auth/get-session",
    );
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer session-token-123");
  });

  it("returns null on 401 or null session, and throws on 5xx", async () => {
    const anon = createHttpBearerSessionVerifier({
      baseUrl: "http://auth.internal:8788",
      fetcher: async () => new Response("null", { status: 200 }),
    });
    await expect(anon("bad")).resolves.toBeNull();

    const rejected = createHttpBearerSessionVerifier({
      baseUrl: "http://auth.internal:8788",
      fetcher: async () => new Response(null, { status: 401 }),
    });
    await expect(rejected("expired")).resolves.toBeNull();

    const broken = createHttpBearerSessionVerifier({
      baseUrl: "http://auth.internal:8788",
      fetcher: async () => new Response("down", { status: 502 }),
    });
    await expect(broken("tok")).rejects.toBeInstanceOf(AuthInternalServiceError);
  });
});
