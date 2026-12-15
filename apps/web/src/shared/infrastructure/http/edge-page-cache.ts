import {
  ETAG_HEADER,
  IF_NONE_MATCH_HEADER,
  ifNoneMatchSatisfied,
  publicCompetitionKeySchema,
  publicTeamRefSchema,
} from "@futrob/api-contracts";
import { parseOrganizationSlug } from "@futrob/organizations";
import { LOCALE_COOKIE, resolveLocale } from "@/shared/presentation/i18n/locale.ts";
import { notModifiedResponse, representationEtag } from "./conditional-response.ts";
import type { EdgeCache } from "./public-read-cache.ts";

/**
 * Policy of a cached portal page: browsers always revalidate (`ETag` → `304`), the Worker keeps
 * a copy per data center for 30 s, the same window the public JSON already accepts (ADR-0024).
 */
export const PUBLIC_PAGE_CACHE_CONTROL = "public, max-age=0, s-maxage=30";

/** Marks a response served from the edge copy, for logs and tests (`hit` | `miss`). */
export const EDGE_CACHE_STATUS_HEADER = "x-futrob-edge-cache";

/**
 * Cookies that never change an anonymous portal page: the UI locale (part of the key) and
 * Cloudflare's bot and clearance cookies. Any other cookie may be a session, so the request
 * skips the cache entirely instead of risking an answer that depends on it.
 */
const NEUTRAL_COOKIES = new Set([LOCALE_COOKIE, "__cf_bm", "cf_clearance", "_cfuvid"]);

/** Portal sections whose HTML is the same for every anonymous visitor, with the search they read. */
const SECTION_SEARCH = {
  teams: [],
  rules: [],
  bracket: ["team", "view"],
  rankings: ["team", "kind"],
} satisfies Readonly<Record<string, readonly string[]>>;

function isCachedSection(section: string): section is keyof typeof SECTION_SEARCH {
  return Object.hasOwn(SECTION_SEARCH, section);
}

/**
 * The cache key of an allowlisted, anonymous portal `GET`, or null when the request must reach
 * the renderer: any other route (cover, calendar, standings and result pages are `no-store`
 * because their share tools revalidate), a request with `Authorization` or a cookie that could
 * be a session, a non-canonical address, or a search parameter the page does not read.
 *
 * The key names the host, the path, the parameters that change the page in a fixed order, the
 * effective locale (from `futrob_locale`, as the root loader resolves it) and the deployment, so
 * a new release never serves HTML that points at assets it no longer ships.
 */
export function edgePageCacheKey(request: Request, deployment: string): string | null {
  if (request.method !== "GET") return null;
  if (request.headers.has("authorization")) return null;
  const cookies = parseCookieNames(request.headers.get("cookie"));
  if (cookies.some(({ name }) => !NEUTRAL_COOKIES.has(name))) return null;

  const url = new URL(request.url);
  const allowed = allowedSearch(url.pathname);
  if (!allowed) return null;
  const search = new URLSearchParams();
  for (const name of new Set(url.searchParams.keys())) {
    const values = url.searchParams.getAll(name);
    if (!allowed.includes(name) || values.length !== 1) return null;
  }
  for (const name of [...allowed].sort()) {
    const value = url.searchParams.get(name);
    if (value !== null) search.set(name, value);
  }
  const localeCookie = cookies.find(({ name }) => name === LOCALE_COOKIE)?.value;
  const locale = resolveLocale(localeCookie === undefined ? undefined : decodeCookie(localeCookie));
  const query = search.toString();
  return `${url.origin}/__edge-page/${encodeURIComponent(deployment)}/${locale}${url.pathname}${query ? `?${query}` : ""}`;
}

function allowedSearch(pathname: string): readonly string[] | null {
  const segments = pathname.split("/").slice(1);
  if (segments.some((segment) => segment === "")) return null;
  const [organizationSlug, competitionKey, section, teamRef, ...rest] = segments;
  if (!organizationSlug || parseOrganizationSlug(organizationSlug) !== organizationSlug) {
    return null;
  }
  if (competitionKey === undefined) return [];
  if (!publicCompetitionKeySchema.safeParse(competitionKey).success) return null;
  if (rest.length > 0 || section === undefined) return null;
  if (teamRef !== undefined) {
    return section === "teams" && publicTeamRefSchema.safeParse(teamRef).success ? [] : null;
  }
  return isCachedSection(section) ? SECTION_SEARCH[section] : null;
}

function parseCookieNames(header: string | null): { name: string; value: string }[] {
  if (!header) return [];
  return header
    .split(";")
    .map((pair) => pair.trim())
    .filter(Boolean)
    .map((pair) => {
      const separator = pair.indexOf("=");
      return separator === -1
        ? { name: pair, value: "" }
        : { name: pair.slice(0, separator).trim(), value: pair.slice(separator + 1).trim() };
    });
}

/**
 * A cookie value as `getCookie` (cookie-es) hands it to the root loader: percent-decoded when it
 * decodes, raw otherwise. The key must resolve the locale exactly as the render will.
 */
function decodeCookie(value: string): string {
  if (!value.includes("%")) return value;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function isStorablePage(response: Response): boolean {
  const cacheControl = response.headers.get("cache-control") ?? "";
  return (
    response.status === 200 &&
    !response.headers.has("set-cookie") &&
    (response.headers.get("content-type") ?? "").startsWith("text/html") &&
    !/(^|[\s,])(no-store|private|no-cache)($|[\s,])/i.test(cacheControl)
  );
}

/**
 * Serves allowlisted anonymous portal pages from the Workers Cache API before TanStack Start
 * runs any loader (#407): a hit never reaches the product API. A miss renders as usual and
 * streams to the visitor; a second branch of the body is stored in the background with a
 * body-derived `ETag`, only for a `200` HTML page without `Set-Cookie` whose loaders did not
 * mark it `no-store` (a failed or share read does). A cache that fails is a miss.
 *
 * Revocation is bounded, not immediate: an unpublished competition's page can stay in a data
 * center's copy for up to 30 s (`s-maxage`). Uploaded images on it are gated on every request
 * (`servePublicMedia`), so they stop loading at once.
 */
export async function serveEdgeCachedPage(input: {
  readonly request: Request;
  readonly deployment: string;
  readonly render: () => Promise<Response>;
  readonly waitUntil: (task: Promise<unknown>) => void;
  readonly cache?: EdgeCache;
}): Promise<Response> {
  const keyUrl = edgePageCacheKey(input.request, input.deployment);
  if (!keyUrl || !input.cache) return input.render();
  const key = new Request(keyUrl, { method: "GET" });

  const hit = await input.cache.match(key).catch(() => undefined);
  if (hit) {
    const response = new Response(hit.body, hit);
    response.headers.set(EDGE_CACHE_STATUS_HEADER, "hit");
    if (
      ifNoneMatchSatisfied(
        input.request.headers.get(IF_NONE_MATCH_HEADER),
        response.headers.get(ETAG_HEADER),
      )
    ) {
      void response.body?.cancel().catch(() => undefined);
      return notModifiedResponse(response);
    }
    return response;
  }

  const rendered = await input.render();
  if (!isStorablePage(rendered) || !rendered.body) return rendered;
  const [toVisitor, toCache] = rendered.body.tee();
  const response = new Response(toVisitor, rendered);
  response.headers.set("cache-control", PUBLIC_PAGE_CACHE_CONTROL);
  response.headers.set(EDGE_CACHE_STATUS_HEADER, "miss");
  const cache = input.cache;
  input.waitUntil(
    (async () => {
      const html = await new Response(toCache).text();
      const stored = new Response(html, { status: 200, headers: response.headers });
      stored.headers.set(ETAG_HEADER, await representationEtag(html));
      stored.headers.delete(EDGE_CACHE_STATUS_HEADER);
      await cache.put(key, stored);
    })().catch(() => undefined),
  );
  return response;
}
