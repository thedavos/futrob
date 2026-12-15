import { describe, expect, it, vi } from "vite-plus/test";
import {
  EDGE_CACHE_STATUS_HEADER,
  PUBLIC_PAGE_CACHE_CONTROL,
  edgePageCacheKey,
  serveEdgeCachedPage,
} from "./edge-page-cache.ts";
import type { EdgeCache } from "./public-read-cache.ts";

const ORIGIN = "https://futrob.test";
const TEAMS = `${ORIGIN}/liga-norte/comp-123/teams`;
const DEPLOYMENT = "deploy-1";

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

function page(html: string, init: ResponseInit = {}) {
  return new Response(html, {
    status: 200,
    ...init,
    headers: { "content-type": "text/html; charset=utf-8", ...init.headers },
  });
}

/** Serves one request and waits for the background store, like `ctx.waitUntil` would. */
async function serve(
  request: Request,
  cache: EdgeCache,
  render: () => Promise<Response>,
): Promise<Response> {
  const pending: Promise<unknown>[] = [];
  const response = await serveEdgeCachedPage({
    request,
    deployment: DEPLOYMENT,
    cache,
    render,
    waitUntil: (task) => pending.push(task),
  });
  const body = await response.clone().text();
  await Promise.all(pending);
  return new Response(response.status === 304 ? null : body, response);
}

describe("edgePageCacheKey (#407)", () => {
  it("keys host, path, the parameters the page reads in a fixed order, locale and deployment", () => {
    const key = edgePageCacheKey(
      new Request(`${ORIGIN}/liga-norte/comp-123/rankings?team=Norte&kind=assists`, {
        headers: { cookie: "futrob_locale=en; __cf_bm=abc" },
      }),
      DEPLOYMENT,
    );
    expect(key).toBe(
      `${ORIGIN}/__edge-page/deploy-1/en/liga-norte/comp-123/rankings?kind=assists&team=Norte`,
    );
    expect(edgePageCacheKey(new Request(TEAMS), DEPLOYMENT)).toBe(
      `${ORIGIN}/__edge-page/deploy-1/es/liga-norte/comp-123/teams`,
    );
    expect(edgePageCacheKey(new Request(TEAMS), "deploy-2")).not.toBe(
      edgePageCacheKey(new Request(TEAMS), DEPLOYMENT),
    );
    expect(
      edgePageCacheKey(new Request(TEAMS.replace(ORIGIN, "https://other.test")), DEPLOYMENT),
    ).not.toBe(edgePageCacheKey(new Request(TEAMS), DEPLOYMENT));
    expect(edgePageCacheKey(new Request(`${ORIGIN}/liga-sur/comp-123/teams`), DEPLOYMENT)).not.toBe(
      edgePageCacheKey(new Request(TEAMS), DEPLOYMENT),
    );
  });

  it("leaves out credentials, unknown cookies, unread parameters and other routes", () => {
    const skipped = [
      new Request(TEAMS, { headers: { authorization: "Bearer token" } }),
      new Request(TEAMS, { headers: { cookie: "better-auth.session_token=abc.def" } }),
      new Request(TEAMS, { headers: { cookie: "futrob_locale=en; tracking=1" } }),
      new Request(TEAMS, { method: "POST" }),
      new Request(`${TEAMS}?utm_source=x`),
      new Request(`${ORIGIN}/liga-norte/comp-123/bracket?team=a&team=b`),
      new Request(`${ORIGIN}/liga-norte/comp-123`),
      new Request(`${ORIGIN}/liga-norte/comp-123/calendar`),
      new Request(`${ORIGIN}/liga-norte/comp-123/standings`),
      new Request(`${ORIGIN}/liga-norte/comp-123/results/abc`),
      new Request(`${ORIGIN}/pricing`),
      new Request(`${ORIGIN}/LIGA-NORTE`),
      new Request(`${ORIGIN}/liga-norte/`),
      new Request(`${ORIGIN}/api/v1/public/plans`),
      new Request(`${ORIGIN}/_serverFn/abc`),
    ];
    for (const request of skipped) {
      expect(edgePageCacheKey(request, DEPLOYMENT), request.url).toBeNull();
    }
    expect(edgePageCacheKey(new Request(`${ORIGIN}/liga-norte`), DEPLOYMENT)).not.toBeNull();
  });
});

describe("serveEdgeCachedPage (#407)", () => {
  it("answers a repeated anonymous visit from the edge without rendering, and 304 to a known validator", async () => {
    const { cache } = memoryEdgeCache();
    const render = vi.fn(async () => page("<html>equipos</html>"));

    const miss = await serve(new Request(TEAMS), cache, render);
    const hit = await serve(new Request(TEAMS), cache, render);

    expect(render).toHaveBeenCalledTimes(1);
    expect(miss.headers.get(EDGE_CACHE_STATUS_HEADER)).toBe("miss");
    expect(miss.headers.get("cache-control")).toBe(PUBLIC_PAGE_CACHE_CONTROL);
    expect(hit.headers.get(EDGE_CACHE_STATUS_HEADER)).toBe("hit");
    expect(await hit.text()).toBe("<html>equipos</html>");
    const etag = hit.headers.get("etag");
    expect(etag).toMatch(/^W\/"[\w-]{22}"$/);

    const revalidated = await serve(
      new Request(TEAMS, { headers: { "If-None-Match": etag ?? "" } }),
      cache,
      render,
    );
    expect(revalidated.status).toBe(304);
    expect(render).toHaveBeenCalledTimes(1);
  });

  it("never serves the anonymous copy to a request with a session, and never stores its page", async () => {
    const { cache, entries } = memoryEdgeCache();
    await serve(new Request(TEAMS), cache, async () => page("<html>anonymous</html>"));
    const render = vi.fn(async () => page("<html>signed in</html>"));

    const signedIn = await serve(
      new Request(TEAMS, { headers: { cookie: "better-auth.session_token=abc.def" } }),
      cache,
      render,
    );

    expect(render).toHaveBeenCalledTimes(1);
    expect(await signedIn.text()).toBe("<html>signed in</html>");
    expect(entries.size).toBe(1);
  });

  it("keeps a separate copy per locale", async () => {
    const { cache } = memoryEdgeCache();
    await serve(new Request(TEAMS), cache, async () => page("<html>es</html>"));
    const english = await serve(
      new Request(TEAMS, { headers: { cookie: "futrob_locale=en" } }),
      cache,
      async () => page("<html>en</html>"),
    );
    expect(await english.text()).toBe("<html>en</html>");

    // The locale resolves as the render reads the cookie (percent-decoded): an encoded `en`
    // reaches the English copy, and Spanish keeps its own.
    const unexpected = async () => page("<html>rendered again</html>");
    const encoded = await serve(
      new Request(TEAMS, { headers: { cookie: "futrob_locale=%65n" } }),
      cache,
      unexpected,
    );
    expect(await encoded.text()).toBe("<html>en</html>");
    expect(encoded.headers.get(EDGE_CACHE_STATUS_HEADER)).toBe("hit");
    const spanish = await serve(new Request(TEAMS), cache, unexpected);
    expect(await spanish.text()).toBe("<html>es</html>");
  });

  it.each([
    ["an error page", page("<html>error</html>", { status: 500 })],
    ["a not-found page", page("<html>404</html>", { status: 404 })],
    ["a page that sets a cookie", page("<html>x</html>", { headers: { "set-cookie": "a=b" } })],
    ["a no-store page", page("<html>x</html>", { headers: { "cache-control": "no-store" } })],
    ["a private page", page("<html>x</html>", { headers: { "cache-control": "private" } })],
    ["a non-HTML answer", new Response("{}", { headers: { "content-type": "application/json" } })],
  ])("does not store %s", async (_label, rendered) => {
    const { cache, entries } = memoryEdgeCache();
    const response = await serve(new Request(TEAMS), cache, async () => rendered.clone());
    expect(response.status).toBe(rendered.status);
    expect(response.headers.get(EDGE_CACHE_STATUS_HEADER)).toBeNull();
    expect(entries.size).toBe(0);
  });

  it("renders when the cache cannot answer or store", async () => {
    const cache: EdgeCache = {
      match: async () => Promise.reject(new Error("cache down")),
      put: async () => Promise.reject(new Error("cache down")),
    };
    const response = await serve(new Request(TEAMS), cache, async () => page("<html>ok</html>"));
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("<html>ok</html>");
  });
});
