/**
 * Conditional GET (RFC 9110 §13) shared by `apps/api`, the web BFF and `@futrob/sdk` (#407).
 *
 * Validators are weak (`W/"…"`) and derived from the serialized body: `sourceRevisionMax` and
 * `updatedAt` do not cover every visible field (team names, verified crests, `WEB_BASE_URL`,
 * include flags), and `hono/compress` changes the bytes, so a strong validator would lie.
 * A server only answers `304` after the read that would have produced the `200` succeeded,
 * so visibility and authorization are decided exactly as for the full answer.
 */
export const ETAG_HEADER = "etag";
export const IF_NONE_MATCH_HEADER = "if-none-match";

/** Private reads may be stored by the caller but must be revalidated on every use. */
export const PRIVATE_REVALIDATE_CACHE_CONTROL = "private, no-cache";

/** Headers RFC 9110 §15.4.5 asks a `304` to repeat from the `200` it stands for. */
export const NOT_MODIFIED_HEADERS = [
  "cache-control",
  "content-location",
  "date",
  "etag",
  "expires",
  "vary",
] as const;

/** The part of a `Headers` the helpers below read (the contracts package has no DOM types). */
export interface ReadableHeaders extends Iterable<[string, string]> {
  get(name: string): string | null;
}

/**
 * The headers of a `304` standing for `from`: the RFC 9110 set, any `extra` (e.g. a request id)
 * and the CORS headers already granted to this origin. A browser rejects a cross-origin `304`
 * without them as a network error, so the client could never reuse its stored body.
 */
export function notModifiedHeaders(
  from: ReadableHeaders,
  extra: readonly string[] = [],
): [string, string][] {
  const headers = new Map<string, string>();
  for (const name of [...NOT_MODIFIED_HEADERS, ...extra]) {
    const value = from.get(name);
    if (value !== null) headers.set(name.toLowerCase(), value);
  }
  for (const [name, value] of from) {
    if (name.toLowerCase().startsWith("access-control-")) headers.set(name.toLowerCase(), value);
  }
  return [...headers];
}

const OPAQUE_TAG = /^[\x21\x23-\x7e\x80-\xff]*$/;

/** `W/"token"`; the token must be an RFC 9110 opaque tag (no quotes, no spaces). */
export function weakEtag(token: string): string {
  if (!OPAQUE_TAG.test(token)) throw new Error("weakEtag: invalid opaque tag");
  return `W/"${token}"`;
}

function opaqueTag(value: string): string | null {
  const trimmed = value.trim();
  const tag = trimmed.startsWith("W/") ? trimmed.slice(2) : trimmed;
  if (tag.length < 2 || !tag.startsWith('"') || !tag.endsWith('"')) return null;
  const inner = tag.slice(1, -1);
  return OPAQUE_TAG.test(inner) ? inner : null;
}

/**
 * Weak comparison of `If-None-Match` against the current validator: true means the stored
 * representation is still current and the server may answer `304` without a body. A malformed
 * header never matches, so the client gets the full answer.
 */
export function ifNoneMatchSatisfied(
  ifNoneMatch: string | null | undefined,
  etag: string | null | undefined,
): boolean {
  if (!ifNoneMatch || !etag) return false;
  const current = opaqueTag(etag);
  if (current === null) return false;
  const header = ifNoneMatch.trim();
  if (header === "*") return true;
  return header.split(",").some((candidate) => opaqueTag(candidate) === current);
}

/** True when a `Cache-Control` value forbids keeping a copy (`no-store`). */
export function forbidsStorage(cacheControl: string | null | undefined): boolean {
  return /(^|[\s,])no-store($|[\s,])/i.test(cacheControl ?? "");
}
