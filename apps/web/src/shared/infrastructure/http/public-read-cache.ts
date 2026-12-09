import { PUBLIC_READ_CACHE_CONTROL } from "@futrob/api-contracts";

/** The slice of the Workers Cache API (`caches.default`) the public reads use. */
export interface EdgeCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

/** Cloudflare's data-center cache, or undefined outside the Workers runtime (Vitest, Node). */
export function workersDefaultCache(): EdgeCache | undefined {
  const runtime: Partial<Pick<typeof globalThis, "caches">> = globalThis;
  return runtime.caches?.default;
}

/**
 * Cache key of a public read: the route path and its validated parameters in a fixed order, so
 * `?platform=pc&q=liga` and `?q=liga&platform=pc` share an entry and unknown parameters never
 * split one. Cookies and headers are not part of it: these routes call the product API without an
 * actor, so the answer is the same for every visitor.
 */
export function publicReadCacheKey(
  request: Request,
  params: Readonly<Record<string, string | number | undefined>> = {},
): string {
  const url = new URL(request.url);
  const search = new URLSearchParams();
  for (const name of Object.keys(params).sort()) {
    const value = params[name];
    if (value !== undefined) search.set(name, String(value));
  }
  const query = search.toString();
  return `${url.origin}${url.pathname}${query ? `?${query}` : ""}`;
}

/**
 * Serves an anonymous public GET from the edge cache. On a miss it runs `load`, which holds
 * everything that costs a round trip (rate limit, product API), and stores the answer only when
 * it succeeded, with the product API's public policy. Every other answer, 4xx, 5xx and 429
 * included, leaves as `no-store` and is never cached.
 */
export async function servePublicRead(input: {
  readonly cacheKey: string;
  readonly load: () => Promise<Response>;
  readonly cache?: EdgeCache;
}): Promise<Response> {
  const cache = input.cache ?? workersDefaultCache();
  const key = new Request(input.cacheKey, { method: "GET" });
  // A cache that cannot answer is a miss: the read still reaches the product API.
  const hit = cache ? await cache.match(key).catch(() => undefined) : undefined;
  // A cached Response has immutable headers; copy it so the BFF can stamp its `X-Request-ID`.
  if (hit) return new Response(hit.body, hit);

  const response = await input.load();
  if (!response.ok) {
    response.headers.set("cache-control", "no-store");
    return response;
  }
  response.headers.set("cache-control", PUBLIC_READ_CACHE_CONTROL);
  if (cache) await cache.put(key, response.clone()).catch(() => undefined);
  return response;
}
