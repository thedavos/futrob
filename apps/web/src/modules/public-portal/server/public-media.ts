import type { ResolvePublicMediaResponse } from "@futrob/api-contracts";
import { IF_NONE_MATCH_HEADER, ifNoneMatchSatisfied } from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { notModifiedResponse } from "@/shared/infrastructure/http/conditional-response.ts";
import type { EdgeCache } from "@/shared/infrastructure/http/public-read-cache.ts";
import { readMedia, type MediaBucket } from "@/shared/infrastructure/media/media-storage.ts";

/**
 * Publication can be withdrawn and an image replaced or removed at any moment, so browsers keep
 * a copy but revalidate it on every use (#407). The revalidation reaches the publication gate,
 * and a `304` costs no bytes.
 */
export const PUBLIC_MEDIA_CACHE_CONTROL = "public, no-cache";

/**
 * Lifetime of the data center's copy of an image's bytes. The copy is keyed by the public path
 * and the version, and only read after the gate confirmed that this version is the public one,
 * so it can outlive the publication without ever being served for it.
 */
const STORED_BYTES_CACHE_CONTROL = "public, max-age=86400";

const empty = (status: number) =>
  new Response(null, { status, headers: { "cache-control": "no-store" } });

/**
 * Serves an uploaded image by its public address (#368). The API resolves the R2 key, which holds
 * the organization id, so the key stays inside the Worker: neither headers nor body repeat it.
 * A `version` (`?v=`) other than the current one names a replaced image and is not found, so new
 * bytes are never cached under an old URL.
 *
 * Every request asks the API first (#407): withdrawing a publication, replacing or removing the
 * image takes effect in every data center at once, without relying on `cache.delete()` (which
 * only reaches the local one) or on an in-flight cache write losing a race. After the gate, the
 * strong `ETag` (the version) answers `304`, and the bytes may come from the edge copy instead
 * of R2.
 */
export async function servePublicMedia(input: {
  readonly bucket: MediaBucket | undefined;
  readonly resolve: () => Promise<ResolvePublicMediaResponse>;
  readonly version: string | null;
  readonly request?: Request;
  readonly cache?: EdgeCache;
  /** Stores the edge copy after the response; without it the copy is stored before answering. */
  readonly waitUntil?: (task: Promise<unknown>) => void;
}): Promise<Response> {
  if (!input.bucket) return empty(503);
  let resolved: ResolvePublicMediaResponse;
  try {
    resolved = await input.resolve();
  } catch (error) {
    if (error instanceof FutrobApiError && error.status === 404) return empty(404);
    return empty(502);
  }
  if (input.version !== null && input.version !== resolved.version) return empty(404);

  const etag = `"${resolved.version}"`;
  const answer = (response: Response) => {
    response.headers.set("cache-control", PUBLIC_MEDIA_CACHE_CONTROL);
    response.headers.set("etag", etag);
    return response;
  };
  if (ifNoneMatchSatisfied(input.request?.headers.get(IF_NONE_MATCH_HEADER), etag)) {
    return notModifiedResponse(answer(new Response(null)));
  }

  const keyUrl = input.request ? storedBytesKey(input.request, resolved.version) : null;
  const key = keyUrl ? new Request(keyUrl, { method: "GET" }) : null;
  const cache = input.cache;
  const stored = key && cache ? await cache.match(key).catch(() => undefined) : undefined;
  if (stored) return answer(new Response(stored.body, stored));

  const response = await readMedia(input.bucket, resolved.key);
  if (!response.ok) return empty(response.status);
  if (!key || !cache || !response.body) return answer(response);
  // The visitor's bytes stream at once; the edge copy is written from the other branch.
  const [toVisitor, toCache] = response.body.tee();
  const copy = new Response(toCache, response);
  copy.headers.set("cache-control", STORED_BYTES_CACHE_CONTROL);
  const store = cache.put(key, copy).catch(() => undefined);
  if (input.waitUntil) input.waitUntil(store);
  else await store;
  return answer(new Response(toVisitor, response));
}

function storedBytesKey(request: Request, version: string): string {
  const url = new URL(request.url);
  return `${url.origin}/__edge-media${url.pathname}?v=${encodeURIComponent(version)}`;
}
