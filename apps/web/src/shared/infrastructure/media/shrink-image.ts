import { detectImageType, type ImageType } from "./media-storage.ts";

/**
 * Longest edge kept in the stored file. Pages show both images far smaller; the social preview
 * card, 1200 × 630, is the largest use of either.
 */
export const MAX_LOGO_EDGE = 1200;
const MAX_COVER_EDGE = 1600;

/** Smallest image LinkedIn accepts for a link preview; portal pages share these files as `og:image`. */
const MIN_PREVIEW = { width: 1200, height: 627 };

/** Below this, a lossy re-encode would cost quality for no useful saving. */
const LIGHT_ENOUGH_BYTES = 100 * 1024;
const QUALITY = 0.9;

/** Longest edge WebP can hold. Chromium crops a longer canvas instead of failing. */
const MAX_WEBP_EDGE = 16_383;

export interface DecodedImage {
  readonly width: number;
  readonly height: number;
  encode(width: number, height: number, type: string): Promise<Blob | null>;
  close(): void;
}

type DecodeImage = (file: Blob) => Promise<DecodedImage>;

/**
 * The image to upload in place of `file`: at most `maxEdge` pixels on its longest edge, as WebP.
 * The edge may stay longer so that an image large enough for a link preview remains so.
 * Returns `file` untouched when it is already light, is animated, cannot be decoded or encoded
 * here, is too long for WebP, or would not get smaller, so an upload never fails because of this
 * step.
 */
export async function shrinkImage(
  file: Blob,
  maxEdge: number,
  decode: DecodeImage = decodeInBrowser,
): Promise<Blob> {
  if (file.size <= LIGHT_ENOUGH_BYTES) return file;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = detectImageType(bytes);
    if (!type || isAnimated(bytes, type)) return file;
    const image = await decode(file);
    try {
      const scale = scaleFor(image, maxEdge);
      const width = Math.max(1, Math.round(image.width * scale));
      const height = Math.max(1, Math.round(image.height * scale));
      if (Math.max(width, height) > MAX_WEBP_EDGE) return file;
      let shrunk = await image.encode(width, height, "image/webp");
      // Safari has no WebP encoder and answers with a PNG. A photo has no alpha to lose as JPEG.
      if (type === "jpeg" && shrunk?.type !== "image/webp") {
        shrunk = await image.encode(width, height, "image/jpeg");
      }
      return shrunk && shrunk.size < file.size ? shrunk : file;
    } finally {
      image.close();
    }
  } catch {
    return file;
  }
}

/**
 * One encoding per chosen file. Encoding again could give another format, so a retry with the same
 * `creationKey` would leave a second object instead of overwriting the first.
 */
const shrunkCovers = new WeakMap<File, Promise<Blob>>();

/** `shrinkImage` for a competition cover. */
export function shrinkCover(file: File): Promise<Blob> {
  const shrunk = shrunkCovers.get(file) ?? shrinkImage(file, MAX_COVER_EDGE);
  shrunkCovers.set(file, shrunk);
  return shrunk;
}

function scaleFor({ width, height }: DecodedImage, maxEdge: number): number {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  if (width < MIN_PREVIEW.width || height < MIN_PREVIEW.height) return scale;
  return Math.max(scale, MIN_PREVIEW.width / width, MIN_PREVIEW.height / height);
}

/** A canvas keeps only the first frame. */
function isAnimated(bytes: Uint8Array, type: ImageType): boolean {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (type === "webp") {
    // VP8X is always the first chunk of an extended file; bit 1 of its flags means animation.
    return view.getUint32(12) === 0x56503858 && (view.getUint8(20) & 0b10) !== 0;
  }
  if (type !== "png") return false;
  // An APNG declares `acTL` before its first `IDAT`.
  for (let offset = 8; offset + 8 <= bytes.byteLength; offset += 12 + view.getUint32(offset)) {
    const chunk = view.getUint32(offset + 4);
    if (chunk === 0x6163544c) return true;
    if (chunk === 0x49444154) return false;
  }
  return false;
}

async function decodeInBrowser(file: Blob): Promise<DecodedImage> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  return {
    width: bitmap.width,
    height: bitmap.height,
    encode(width, height, type) {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) return Promise.resolve(null);
      context.imageSmoothingQuality = "high";
      context.drawImage(bitmap, 0, 0, width, height);
      return new Promise((resolve) => canvas.toBlob(resolve, type, QUALITY));
    },
    close: () => bitmap.close(),
  };
}
