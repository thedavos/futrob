import { createHash } from "node:crypto";
import { createMiddleware } from "hono/factory";
import {
  ETAG_HEADER,
  IF_NONE_MATCH_HEADER,
  NOT_MODIFIED_HEADERS,
  REQUEST_ID_HEADER,
  forbidsStorage,
  ifNoneMatchSatisfied,
  weakEtag,
} from "@futrob/api-contracts";

export interface ConditionalGetOptions {
  /**
   * Replaces `Cache-Control` on the `200` (and its `304`). Private reads use
   * `PRIVATE_REVALIDATE_CACHE_CONTROL` so the caller may keep a copy that it revalidates on every
   * use; without it the route's own policy stays.
   */
  readonly cacheControl?: string;
  /** Request headers the answer depends on, appended to `Vary`. */
  readonly vary?: readonly string[];
}

/** Weak validator of a serialized body: 128 bits of SHA-256, base64url. */
export function representationEtag(body: string): string {
  return weakEtag(createHash("sha256").update(body).digest("base64url").slice(0, 22));
}

function appendVary(headers: Headers, names: readonly string[]): void {
  if (names.length === 0) return;
  const current = (headers.get("vary") ?? "")
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  const known = new Set(current.map((name) => name.toLowerCase()));
  for (const name of names) {
    if (!known.has(name.toLowerCase())) current.push(name);
  }
  headers.set("vary", current.join(", "));
}

/**
 * `ETag` / `If-None-Match` → `304` for JSON reads (#407). It runs after the handler, so the
 * publication gate (public portal) or the authorization decision (statistics) has already
 * produced a `200` before a `304` is considered: a revoked, unpublished or forbidden read keeps
 * its 401/403/404 even when the caller still holds the old validator. Only `200` bodies are
 * touched, so errors keep `no-store`; a `no-store` read in a group without its own policy (share
 * reads) is left alone: nobody may keep it, so there is nothing to revalidate.
 *
 * This saves the transfer, not the read: the use case runs on every request.
 */
export function conditionalGet(options: ConditionalGetOptions = {}) {
  return createMiddleware(async (c, next) => {
    await next();
    const method = c.req.method;
    if (method !== "GET" && method !== "HEAD") return;
    const response = c.res;
    if (response.status !== 200) return;
    if (!(response.headers.get("content-type") ?? "").includes("application/json")) return;
    // A route group that names its own policy opts its successful reads in (statistics bodies are
    // built `no-store` by `jsonResponse`); otherwise a `no-store` read stays out.
    if (options.cacheControl) response.headers.set("cache-control", options.cacheControl);
    if (forbidsStorage(response.headers.get("cache-control"))) return;

    const etag = representationEtag(await response.clone().text());
    response.headers.set(ETAG_HEADER, etag);
    appendVary(response.headers, options.vary ?? []);

    if (!ifNoneMatchSatisfied(c.req.header(IF_NONE_MATCH_HEADER), etag)) return;
    const headers = new Headers();
    for (const name of [...NOT_MODIFIED_HEADERS, REQUEST_ID_HEADER]) {
      const value = response.headers.get(name);
      if (value !== null) headers.set(name, value);
    }
    // Not awaited: cancelling one branch of a cloned (teed) body can wait for the other branch.
    void response.body?.cancel().catch(() => undefined);
    // Hono copies the previous response's headers into a replacement (Content-Length included),
    // which a bodiless 304 must not carry; clear it first so only the validator headers remain.
    c.res = undefined;
    c.res = new Response(null, { status: 304, headers });
  });
}
