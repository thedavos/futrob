import type { ResolvePublicMediaResponse } from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { readMedia, type MediaBucket } from "@/shared/infrastructure/media/media-storage.ts";

/**
 * Publication can be revoked, so a copy is kept only briefly and then revalidated against the
 * API's visibility rule: an unpublished competition's image stops loading within this window.
 */
const PUBLIC_MEDIA_CACHE = "public, max-age=300";

const empty = (status: number) =>
  new Response(null, { status, headers: { "cache-control": "no-store" } });

/**
 * Serves an uploaded image by its public address (#368). The API resolves the R2 key, which holds
 * the organization id, so the key stays inside the Worker: neither headers nor body repeat it.
 * A `version` (`?v=`) other than the current one names a replaced image and is not found, so new
 * bytes are never cached under an old URL.
 */
export async function servePublicMedia(input: {
  readonly bucket: MediaBucket | undefined;
  readonly resolve: () => Promise<ResolvePublicMediaResponse>;
  readonly version: string | null;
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
  const response = await readMedia(input.bucket, resolved.key);
  if (!response.ok) return empty(response.status);
  response.headers.set("cache-control", PUBLIC_MEDIA_CACHE);
  return response;
}
