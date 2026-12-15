import { isEaClubCrestUrl } from "@futrob/ea-clubs";

const MAX_BYTES = 512 * 1024;

// Accept only the exact provider URLs built from an edition and a stored crest id.
// A broken or slow provider must not prevent a spectator seeing the score.
export async function readVerifiedCrest(
  fetcher: typeof fetch,
  url: string | null,
): Promise<Buffer | null> {
  if (!url || !isEaClubCrestUrl(url)) return null;
  try {
    const response = await fetcher(url, {
      redirect: "error",
      signal: AbortSignal.timeout(1500),
      headers: { Accept: "image/png" },
    });
    if (
      !response.ok ||
      response.headers.get("content-type")?.split(";")[0] !== "image/png" ||
      Number(response.headers.get("content-length")) > MAX_BYTES
    ) {
      await response.body?.cancel();
      return null;
    }
    if (!response.body) return null;
    const chunks: Uint8Array[] = [];
    let total = 0;
    for await (const chunk of response.body) {
      total += chunk.byteLength;
      if (total > MAX_BYTES) return null;
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks, total);
    return bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) ? bytes : null;
  } catch {
    return null;
  }
}
