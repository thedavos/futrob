import type { ResolvePublicMediaResponse } from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { readMedia, type MediaBucket } from "@/shared/infrastructure/media/media-storage.ts";

/** An unversioned URL shows the next upload too, so browsers and CDNs only keep it briefly. */
const UNVERSIONED_CACHE = "public, max-age=300";

const empty = (status: number) =>
  new Response(null, { status, headers: { "cache-control": "no-store" } });

/**
 * Serves an uploaded image by its public address (#368). The API resolves the R2 key, which holds
 * the organization id, so the key stays inside the Worker: neither headers nor body repeat it.
 * `versioned` URLs (`?v=`) change with each upload and keep `readMedia`'s immutable cache.
 */
export async function servePublicMedia(input: {
  readonly bucket: MediaBucket | undefined;
  readonly resolve: () => Promise<ResolvePublicMediaResponse>;
  readonly versioned: boolean;
}): Promise<Response> {
  if (!input.bucket) return empty(503);
  let key: string;
  try {
    ({ key } = await input.resolve());
  } catch (error) {
    if (error instanceof FutrobApiError && error.status === 404) return empty(404);
    return empty(502);
  }
  const response = await readMedia(input.bucket, key);
  if (!response.ok) return empty(response.status);
  if (!input.versioned) response.headers.set("cache-control", UNVERSIONED_CACHE);
  return response;
}
