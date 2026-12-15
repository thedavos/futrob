import {
  RESULT_GRAPHIC_DIMENSIONS,
  RESULT_GRAPHIC_MAX_BYTES,
  type GetPublicResultGraphicQuery,
} from "@futrob/api-contracts";

const signature = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82];
const end = [0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130];

/** Bound the streamed body even when the server omits Content-Length. */
export async function readResultPng(
  response: Response,
  format: GetPublicResultGraphicQuery["format"],
) {
  const type = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (
    response.status !== 200 ||
    type !== "image/png" ||
    !response.body ||
    Number(response.headers.get("content-length")) > RESULT_GRAPHIC_MAX_BYTES
  ) {
    await response.body?.cancel();
    throw new TypeError("Invalid result graphic response");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > RESULT_GRAPHIC_MAX_BYTES) {
        await reader.cancel();
        throw new RangeError("Result graphic exceeds byte limit");
      }
      chunks.push(chunk.value);
    }
  } finally {
    reader.releaseLock();
  }
  const png = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    png.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const view = new DataView(png.buffer);
  const { width, height } = RESULT_GRAPHIC_DIMENSIONS[format];
  if (
    size < 57 ||
    !signature.every((byte, i) => png[i] === byte) ||
    !end.every((byte, i) => png[size - end.length + i] === byte) ||
    view.getUint32(16) !== width ||
    view.getUint32(20) !== height
  ) {
    throw new TypeError("Invalid result PNG");
  }
  return png;
}
