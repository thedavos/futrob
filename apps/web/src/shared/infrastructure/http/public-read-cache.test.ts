import { PUBLIC_READ_CACHE_CONTROL } from "@futrob/api-contracts";
import { describe, expect, it, vi } from "vite-plus/test";
import { apiErrorResponse, jsonResponse } from "./api-response.ts";
import { publicReadCacheKey, servePublicRead, type EdgeCache } from "./public-read-cache.ts";
import { withBffRequestCorrelation } from "./request-correlation.ts";

function memoryEdgeCache() {
  const entries = new Map<string, Response>();
  const cache: EdgeCache = {
    match: async (request) => entries.get(request.url)?.clone(),
    put: async (request, response) => {
      entries.set(request.url, response);
    },
  };
  return { cache, entries };
}

const PLANS_URL = "https://futrob.test/api/v1/public/plans";

describe("servePublicRead", () => {
  it("stores a successful read with the public policy and serves the next one from the cache", async () => {
    const { cache, entries } = memoryEdgeCache();
    const load = vi.fn(async () => jsonResponse({ plans: [{ code: "free" }] }));
    const cacheKey = publicReadCacheKey(new Request(PLANS_URL));

    const request = new Request(PLANS_URL);
    const miss = await servePublicRead({ request, cache, cacheKey, load });
    const hit = await servePublicRead({ request, cache, cacheKey, load });

    expect(load).toHaveBeenCalledTimes(1);
    expect(entries.size).toBe(1);
    expect(miss.headers.get("cache-control")).toBe(PUBLIC_READ_CACHE_CONTROL);
    expect(hit.headers.get("cache-control")).toBe(PUBLIC_READ_CACHE_CONTROL);
    expect(await hit.json()).toEqual({ plans: [{ code: "free" }] });
  });

  it("lets the BFF correlation stamp a hit, whose cached headers are immutable", async () => {
    // Like `caches.default.match()`, hand back a fetched Response: its headers are immutable.
    const stored = new Map<string, string>();
    const cache: EdgeCache = {
      match: async (request) => {
        const body = stored.get(request.url);
        return body === undefined
          ? undefined
          : fetch(`data:application/json,${encodeURIComponent(body)}`);
      },
      put: async (request, response) => {
        stored.set(request.url, await response.text());
      },
    };
    const load = vi.fn(async () => jsonResponse({ plans: [] }));
    const logger = { info: vi.fn(), error: vi.fn() };
    const read = (requestId: string) => {
      const request = new Request(PLANS_URL, { headers: { "X-Request-ID": requestId } });
      return withBffRequestCorrelation(
        request,
        () => servePublicRead({ request, cache, cacheKey: publicReadCacheKey(request), load }),
        { logger },
      );
    };

    const miss = await read("11111111-1111-4111-8111-111111111111");
    const hit = await read("22222222-2222-4222-8222-222222222222");

    expect(miss.status).toBe(200);
    expect(hit.status).toBe(200);
    expect(hit.headers.get("x-request-id")).toBe("22222222-2222-4222-8222-222222222222");
    expect(await hit.json()).toEqual({ plans: [] });
    expect(load).toHaveBeenCalledTimes(1);
    expect(logger.error).not.toHaveBeenCalled();
  });

  it.each([400, 429, 500, 503])("answers %i as no-store and never caches it", async (status) => {
    const { cache, entries } = memoryEdgeCache();
    const failed = apiErrorResponse(status, { code: "api.error", messageKey: "errors.api" });
    failed.headers.set("cache-control", PUBLIC_READ_CACHE_CONTROL);
    const response = await servePublicRead({
      request: new Request(PLANS_URL),
      cache,
      cacheKey: publicReadCacheKey(new Request(PLANS_URL)),
      load: async () => failed,
    });

    expect(response.status).toBe(status);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(entries.size).toBe(0);
  });

  it("still reaches the product API when the cache fails", async () => {
    const cache: EdgeCache = {
      match: async () => Promise.reject(new Error("cache down")),
      put: async () => Promise.reject(new Error("cache down")),
    };
    const response = await servePublicRead({
      request: new Request(PLANS_URL),
      cache,
      cacheKey: publicReadCacheKey(new Request(PLANS_URL)),
      load: async () => jsonResponse({ plans: [] }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ plans: [] });
  });

  it("stores the validator with the copy and answers 304 from a hit without reloading (#407)", async () => {
    const { cache } = memoryEdgeCache();
    const load = vi.fn(async () => jsonResponse({ plans: [{ code: "free" }] }));
    const cacheKey = publicReadCacheKey(new Request(PLANS_URL));

    const miss = await servePublicRead({ request: new Request(PLANS_URL), cache, cacheKey, load });
    const etag = miss.headers.get("etag");
    expect(etag).toMatch(/^W\/"[\w-]{22}"$/);
    const revalidated = await servePublicRead({
      request: new Request(PLANS_URL, { headers: { "If-None-Match": etag ?? "" } }),
      cache,
      cacheKey,
      load,
    });

    expect(load).toHaveBeenCalledTimes(1);
    expect(revalidated.status).toBe(304);
    expect(revalidated.headers.get("etag")).toBe(etag);
    expect(revalidated.headers.get("cache-control")).toBe(PUBLIC_READ_CACHE_CONTROL);
    expect(await revalidated.text()).toBe("");
  });

  it("never answers 304 to a failed read, whatever validator the browser holds", async () => {
    const { cache } = memoryEdgeCache();
    const response = await servePublicRead({
      request: new Request(PLANS_URL, { headers: { "If-None-Match": "*" } }),
      cache,
      cacheKey: publicReadCacheKey(new Request(PLANS_URL)),
      load: async () => apiErrorResponse(404, { code: "api.not_found", messageKey: "errors.api" }),
    });
    expect(response.status).toBe(404);
  });

  it("keys by validated parameters in a fixed order, ignoring the rest", () => {
    const request = new Request(`${PLANS_URL}?utm=x&b=2&a=1`);
    expect(publicReadCacheKey(request)).toBe(PLANS_URL);
    expect(publicReadCacheKey(request, { b: 2, a: "1", c: undefined })).toBe(
      `${PLANS_URL}?a=1&b=2`,
    );
  });
});
