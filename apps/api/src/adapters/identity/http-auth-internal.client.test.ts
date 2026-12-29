import { asActorId } from "@futrob/shared-kernel";
import { describe, expect, it, vi } from "vite-plus/test";
import {
  AuthInternalServiceError,
  createHttpAuthInternalAdapters,
  createHttpBearerSessionResolver,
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

describe("createHttpBearerSessionResolver", () => {
  const baseUrl = "http://auth.internal:8788";
  const internalSecret = "internal-auth-secret-of-at-least-32-chars";

  it("resolves the ActorId through the service-authenticated internal endpoint", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ actorId: "actor-9" }));
    const resolve = createHttpBearerSessionResolver({ baseUrl, internalSecret, fetcher });

    await expect(resolve("session-token-123")).resolves.toMatchObject({ actorId: "actor-9" });
    const [url, init] = fetcher.mock.calls[0] ?? [];
    // Not the public `get-session`: Better Auth's per-IP quota would be shared by every client.
    expect(url instanceof URL ? url.href : String(url)).toBe(
      "http://auth.internal:8788/internal/sessions/resolve",
    );
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${internalSecret}`);
    expect(JSON.parse(String(init?.body))).toEqual({ token: "session-token-123" });
  });

  it("returns null for an unknown session and fails closed on refusals or bad payloads", async () => {
    const respond = (response: Response) =>
      createHttpBearerSessionResolver({ baseUrl, internalSecret, fetcher: async () => response });

    await expect(respond(Response.json({ actorId: null }))("expired")).resolves.toMatchObject({
      actorId: null,
    });
    for (const response of [
      new Response(null, { status: 401 }),
      new Response("down", { status: 502 }),
      Response.json({ unexpected: true }),
    ]) {
      await expect(respond(response)("tok")).rejects.toBeInstanceOf(AuthInternalServiceError);
    }
  });
});
