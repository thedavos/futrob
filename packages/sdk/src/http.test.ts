import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { FutrobApiError } from "./errors.ts";
import { HttpClient } from "./http.ts";
import type { HttpResponseBody } from "./wire-body.ts";

describe("HttpClient request correlation", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends the configured request ID on runtimes without Web Crypto, such as Hermes", async () => {
    vi.stubGlobal("crypto", undefined);
    const sent: (string | null)[] = [];
    const client = new HttpClient({
      baseUrl: "https://api.futrob.test",
      createRequestId: () => "7a1d3c52-9f0e-4b8a-a1c4-5d2e6f708192",
      fetchImpl: async (_input, init) => {
        sent.push(new Headers(init?.headers).get("X-Request-ID"));
        return Response.json({ ok: true });
      },
    });

    await client.request({ path: "/meta/ping", method: "GET", parse: (data) => data });

    expect(sent).toEqual(["7a1d3c52-9f0e-4b8a-a1c4-5d2e6f708192"]);
  });

  it("uses the response header when a legacy error body has no request ID", async () => {
    const requestId = "1f8c914e-a307-42aa-b2ea-ec6cfefaba83";
    const client = new HttpClient({
      baseUrl: "https://api.futrob.test",
      fetchImpl: async () =>
        Response.json(
          { code: "api.unauthorized", messageKey: "errors.api.unauthorized" },
          { status: 401, headers: { "X-Request-ID": requestId } },
        ),
    });

    await expect(
      client.request({
        path: "/identity/onboarding",
        method: "GET",
        parse: (data: HttpResponseBody) => data,
      }),
    ).rejects.toMatchObject({ requestId, status: 401 });
  });

  it("propagates retryAfterSeconds from a typed rate-limit response", async () => {
    const client = new HttpClient({
      baseUrl: "https://api.futrob.test",
      fetchImpl: async () =>
        Response.json(
          {
            code: "api.rate_limited",
            messageKey: "errors.api.rate_limited",
            retryAfterSeconds: 37,
          },
          { status: 429, headers: { "Retry-After": "37" } },
        ),
    });

    await expect(
      client.request({
        path: "/game-data/clubs/search",
        method: "GET",
        parse: (data: HttpResponseBody) => data,
      }),
    ).rejects.toMatchObject({
      code: "api.rate_limited",
      retryAfterSeconds: 37,
      status: 429,
    });
  });

  it("falls back to Retry-After when a legacy rate-limit body omits retry metadata", async () => {
    const client = new HttpClient({
      baseUrl: "https://api.futrob.test",
      fetchImpl: async () =>
        Response.json(
          { code: "api.rate_limited", messageKey: "errors.api.rate_limited" },
          { status: 429, headers: { "Retry-After": "41" } },
        ),
    });

    await expect(
      client.request({
        path: "/game-data/clubs/search",
        method: "GET",
        parse: (data: HttpResponseBody) => data,
      }),
    ).rejects.toMatchObject({ retryAfterSeconds: 41, status: 429 });
  });

  it("sends X-Request-ID on every request", async () => {
    let sent: string | null = null;
    const client = new HttpClient({
      baseUrl: "https://api.futrob.test",
      fetchImpl: async (_input, init) => {
        sent = new Headers(init?.headers).get("X-Request-ID");
        return Response.json({ ok: true });
      },
    });

    await client.request({
      path: "/meta/ping",
      method: "GET",
      parse: (data: HttpResponseBody) => data,
    });

    expect(sent).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });

  it("throws FutrobApiError for API failures", async () => {
    const client = new HttpClient({
      baseUrl: "https://api.futrob.test",
      fetchImpl: async () =>
        Response.json(
          { code: "api.unauthorized", messageKey: "errors.api.unauthorized" },
          { status: 401 },
        ),
    });

    await expect(
      client.request({
        path: "/identity/onboarding",
        method: "GET",
        parse: (data: HttpResponseBody) => data,
      }),
    ).rejects.toBeInstanceOf(FutrobApiError);
  });

  it("keeps the HTTP status of a refusal whose body stream fails", async () => {
    const brokenBody = (status: number) =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.error(new TypeError("network error"));
          },
        }),
        { status },
      );
    const client = new HttpClient({
      baseUrl: "https://api.futrob.test",
      fetchImpl: async () => brokenBody(403),
    });

    const failure = client.request({
      path: "/organizations/org-1/competitions/c-1/rankings",
      method: "GET",
      parse: (data: HttpResponseBody) => data,
    });

    await expect(failure).rejects.toBeInstanceOf(FutrobApiError);
    await expect(failure).rejects.toMatchObject({ status: 403, code: "sdk.http_error" });
  });

  it("still fails a successful response whose body stream fails", async () => {
    const client = new HttpClient({
      baseUrl: "https://api.futrob.test",
      fetchImpl: async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.error(new TypeError("network error"));
            },
          }),
          { status: 200 },
        ),
    });

    await expect(
      client.request({ path: "/players/me", method: "GET", parse: (data) => data }),
    ).rejects.toBeInstanceOf(TypeError);
  });

  it("keeps Retry-After on a rate limit whose body is not an API error", async () => {
    for (const body of ["", "Too Many Requests", '{"code":']) {
      const client = new HttpClient({
        baseUrl: "https://api.futrob.test",
        fetchImpl: async () =>
          new Response(body, { status: 429, headers: { "Retry-After": "37" } }),
      });

      await expect(
        client.request({ path: "/identity/onboarding", method: "GET", parse: (data) => data }),
      ).rejects.toMatchObject({ status: 429, retryAfterSeconds: 37 });
    }
  });
});
