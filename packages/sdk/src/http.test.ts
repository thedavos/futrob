import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createMemoryConditionalReadStore } from "./conditional-reads.ts";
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

describe("HttpClient conditional reads (#407)", () => {
  const base = "https://api.futrob.test";
  const parse = (data: HttpResponseBody) => data;

  function recordingServer(answers: Array<(ifNoneMatch: string | null) => Response>) {
    const sent: (string | null)[] = [];
    const fetchImpl: typeof fetch = async (_input, init) => {
      const ifNoneMatch = new Headers(init?.headers).get("If-None-Match");
      sent.push(ifNoneMatch);
      const answer = answers.shift();
      if (!answer) throw new Error("unexpected request");
      return answer(ifNoneMatch);
    };
    return { sent, fetchImpl };
  }

  const ok = (body: unknown, etag: string, cacheControl = "private, no-cache") =>
    Response.json(body, { headers: { ETag: etag, "Cache-Control": cacheControl } });
  const notModified = (etag: string) =>
    new Response(null, { status: 304, headers: { ETag: etag } });

  it("revalidates with the stored validator and answers a 304 from the stored body", async () => {
    const store = createMemoryConditionalReadStore();
    const server = recordingServer([
      () => ok({ standings: 1 }, 'W/"a"'),
      () => notModified('W/"a"'),
    ]);
    const client = new HttpClient({
      baseUrl: base,
      fetchImpl: server.fetchImpl,
      conditionalReads: { store, partition: () => "actor-1" },
    });

    expect(await client.request({ path: "/stats", method: "GET", parse })).toEqual({
      standings: 1,
    });
    expect(await client.request({ path: "/stats", method: "GET", parse })).toEqual({
      standings: 1,
    });
    expect(server.sent).toEqual([null, 'W/"a"']);
  });

  it("never answers one partition with another's stored body", async () => {
    const store = createMemoryConditionalReadStore();
    let actor = "actor-1";
    const server = recordingServer([
      () => ok({ mine: 1 }, 'W/"a"'),
      () => ok({ yours: 2 }, 'W/"b"'),
    ]);
    const client = new HttpClient({
      baseUrl: base,
      fetchImpl: server.fetchImpl,
      conditionalReads: { store, partition: () => actor },
    });

    await client.request({ path: "/stats", method: "GET", parse });
    actor = "actor-2";
    expect(await client.request({ path: "/stats", method: "GET", parse })).toEqual({ yours: 2 });
    expect(server.sent).toEqual([null, null]);
  });

  it("drops the stored body once access is refused, and keeps no-store answers out", async () => {
    const store = createMemoryConditionalReadStore();
    const server = recordingServer([
      () => ok({ standings: 1 }, 'W/"a"'),
      () =>
        Response.json(
          { code: "api.forbidden", messageKey: "errors.api.forbidden" },
          { status: 403 },
        ),
      () => ok({ standings: 1 }, 'W/"a"', "no-store"),
      () => ok({ standings: 1 }, 'W/"a"'),
    ]);
    const client = new HttpClient({
      baseUrl: base,
      fetchImpl: server.fetchImpl,
      conditionalReads: { store, partition: () => "actor-1" },
    });

    await client.request({ path: "/stats", method: "GET", parse });
    await expect(client.request({ path: "/stats", method: "GET", parse })).rejects.toMatchObject({
      status: 403,
    });
    await client.request({ path: "/stats", method: "GET", parse });
    await client.request({ path: "/stats", method: "GET", parse });
    expect(server.sent).toEqual([null, 'W/"a"', null, null]);
  });

  it("reports a 304 it did not ask for as an API error instead of an empty answer", async () => {
    const client = new HttpClient({
      baseUrl: base,
      maxRetries: 2,
      fetchImpl: async () => notModified('W/"a"'),
    });

    const failure = client.request({ path: "/stats", method: "GET", parse });
    await expect(failure).rejects.toBeInstanceOf(FutrobApiError);
    await expect(failure).rejects.toMatchObject({ status: 304 });
  });

  it("leaves a caller's own validator alone and never answers its 304 with a stored body", async () => {
    const store = createMemoryConditionalReadStore();
    const server = recordingServer([
      () => ok({ standings: 1 }, 'W/"sdk"'),
      () => notModified('W/"caller"'),
    ]);
    let extra: Record<string, string> = {};
    const client = new HttpClient({
      baseUrl: base,
      fetchImpl: server.fetchImpl,
      getExtraHeaders: () => extra,
      conditionalReads: { store, partition: () => "actor-1" },
    });

    await client.request({ path: "/stats", method: "GET", parse });
    extra = { "if-none-match": 'W/"caller"' };
    const failure = client.request({ path: "/stats", method: "GET", parse });
    await expect(failure).rejects.toMatchObject({ status: 304 });
    expect(server.sent).toEqual([null, 'W/"caller"']);
  });

  it("forgets a stored body the schema rejects and reads the full answer once", async () => {
    const store = createMemoryConditionalReadStore();
    const server = recordingServer([
      () => ok({ version: 1 }, 'W/"a"'),
      () => notModified('W/"a"'),
      () => ok({ version: 2 }, 'W/"b"'),
    ]);
    let schema = 1;
    const strict = (data: HttpResponseBody) => {
      if ((data as { version: number }).version < schema) throw new Error("outdated shape");
      return data;
    };
    const client = new HttpClient({
      baseUrl: base,
      fetchImpl: server.fetchImpl,
      conditionalReads: { store, partition: () => "actor-1" },
    });

    await client.request({ path: "/stats", method: "GET", parse: strict });
    schema = 2;
    expect(await client.request({ path: "/stats", method: "GET", parse: strict })).toEqual({
      version: 2,
    });
    expect(server.sent).toEqual([null, 'W/"a"', null]);
    expect(store.get("actor-1\nhttps://api.futrob.test/stats")?.etag).toBe('W/"b"');
  });

  it("evicts the least recently used entry beyond its bounds", async () => {
    const store = createMemoryConditionalReadStore({ maxEntries: 2 });
    store.set("a", { etag: 'W/"a"', body: "{}" });
    store.set("b", { etag: 'W/"b"', body: "{}" });
    store.get("a");
    store.set("c", { etag: 'W/"c"', body: "{}" });
    expect(store.get("b")).toBeUndefined();
    expect(store.get("a")?.etag).toBe('W/"a"');
    expect(store.get("c")?.etag).toBe('W/"c"');
  });
});
