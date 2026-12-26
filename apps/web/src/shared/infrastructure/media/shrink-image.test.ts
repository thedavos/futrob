import { describe, expect, it, vi } from "vite-plus/test";
import { shrinkImage, type DecodedImage } from "./shrink-image.ts";

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff, 0xe0];
const ascii = (text: string) => Array.from(text, (char) => char.charCodeAt(0));
const chunk = (name: string) => [0, 0, 0, 0, ...ascii(name), 0, 0, 0, 0];
const webp = (flags: number) => [...ascii("RIFF\0\0\0\0WEBPVP8X"), 10, 0, 0, 0, flags];

function imageFile(header: readonly number[], size = 500_000) {
  const bytes = new Uint8Array(size);
  bytes.set(header);
  return new File([bytes], "image");
}

/** A decoded image whose encoder answers with `encoded(type)`. */
function decoded(width: number, height: number, encoded: (type: string) => Blob | null) {
  const encode = vi.fn<DecodedImage["encode"]>(async (_width, _height, type) => encoded(type));
  const close = vi.fn<() => void>();
  return { encode, close, decode: async () => ({ width, height, encode, close }) };
}

const blob = (type: string, size = 1_000) => new Blob([new Uint8Array(size)], { type });

describe("shrinkImage", () => {
  it.each([
    { name: "landscape", from: [4000, 3000], to: [1600, 1200] },
    { name: "portrait", from: [3000, 4000], to: [1200, 1600] },
    { name: "already small", from: [800, 600], to: [800, 600] },
    { name: "panoramic, down to the link preview height", from: [3000, 1000], to: [1881, 627] },
    { name: "tall, down to the link preview width", from: [2000, 4000], to: [1200, 2400] },
    { name: "panoramic but never tall enough", from: [3000, 600], to: [1600, 320] },
    { name: "a sliver", from: [9000, 1], to: [1600, 1] },
  ])("fits a $name image inside the longest edge", async ({ from, to }) => {
    const image = decoded(from[0]!, from[1]!, blob);

    const result = await shrinkImage(imageFile(JPEG), 1600, image.decode);

    expect(result.type).toBe("image/webp");
    expect(image.encode.mock.calls).toEqual([[to[0], to[1], "image/webp"]]);
    expect(image.close).toHaveBeenCalledOnce();
  });

  it("re-encodes a photo as JPEG when the browser cannot write WebP", async () => {
    const image = decoded(4000, 3000, (type) =>
      type === "image/jpeg" ? blob(type) : blob("image/png"),
    );

    expect((await shrinkImage(imageFile(JPEG), 1600, image.decode)).type).toBe("image/jpeg");
  });

  it("never turns a PNG into JPEG, which would drop its transparency", async () => {
    const image = decoded(4000, 3000, () => blob("image/png"));

    expect((await shrinkImage(imageFile(PNG), 1200, image.decode)).type).toBe("image/png");
    expect(image.encode).toHaveBeenCalledOnce();
  });

  it.each([
    { name: "is not smaller", encoded: () => blob("image/webp", 500_000) },
    { name: "is missing", encoded: () => null },
  ])("keeps the original when the encoded image $name", async ({ encoded }) => {
    const file = imageFile(PNG);
    const image = decoded(4000, 3000, encoded);

    expect(await shrinkImage(file, 1200, image.decode)).toBe(file);
    expect(image.close).toHaveBeenCalledOnce();
  });

  it("keeps the original when WebP would crop it", async () => {
    const file = imageFile(PNG);
    const image = decoded(1200, 18_000, blob);

    expect(await shrinkImage(file, 1600, image.decode)).toBe(file);
    expect(image.encode).not.toHaveBeenCalled();
    expect(image.close).toHaveBeenCalledOnce();
  });

  it("keeps the original when the browser cannot decode it", async () => {
    const file = imageFile(PNG);

    expect(await shrinkImage(file, 1200, () => Promise.reject(new Error("decode")))).toBe(file);
  });

  it.each([
    { name: "a light file", file: imageFile(PNG, 100 * 1024) },
    { name: "an animated PNG", file: imageFile([...PNG, ...chunk("IHDR"), ...chunk("acTL")]) },
    { name: "an animated WebP", file: imageFile(webp(0b10)) },
    { name: "another format", file: imageFile(ascii("GIF89a")) },
  ])("leaves $name untouched", async ({ file }) => {
    const image = decoded(4000, 3000, blob);

    expect(await shrinkImage(file, 1200, image.decode)).toBe(file);
    expect(image.encode).not.toHaveBeenCalled();
  });

  it.each([
    {
      name: "PNG",
      file: imageFile([...PNG, ...chunk("IHDR"), ...chunk("IDAT"), ...chunk("acTL")]),
    },
    { name: "WebP", file: imageFile(webp(0b10000)) },
  ])("shrinks a still $name", async ({ file }) => {
    const image = decoded(4000, 3000, blob);

    expect((await shrinkImage(file, 1200, image.decode)).type).toBe("image/webp");
  });
});
