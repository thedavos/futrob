import { readFile } from "node:fs/promises";
import { parse } from "opentype.js";
import sharp from "sharp";
import { RESULT_GRAPHIC_DIMENSIONS, RESULT_GRAPHIC_MAX_BYTES } from "@futrob/api-contracts";

import { standingCrestSize } from "./standings-artwork.ts";
import { championCrestSize, resultArtwork, type GraphicInput } from "./result-artwork.ts";

type CrestReader = (url: string | null) => Promise<Buffer | null>;
const asset = (file: string) =>
  readFile(new URL("../../../../assets/result-graphics/" + file, import.meta.url));
async function loadAssets() {
  const [font, background, trophy, logo] = await Promise.all([
    asset("Satoshi-Bold.ttf"),
    asset("background-match.webp"),
    asset("trophy-cup.webp"),
    asset("logo.svg"),
  ]);
  // Scale the artwork once per format. A lossless PNG keeps every output pixel identical.
  const scaled = (format: GraphicInput["format"]) => {
    const { width, height } = RESULT_GRAPHIC_DIMENSIONS[format];
    return sharp(background)
      .resize(width, height, { fit: "cover", position: "right" })
      .png()
      .toBuffer();
  };
  const [feed, story, social] = await Promise.all([
    scaled("feed"),
    scaled("story"),
    scaled("social"),
  ]);
  return {
    font: parse(Uint8Array.from(font).buffer),
    backgrounds: { feed, story, social } satisfies Record<GraphicInput["format"], Buffer>,
    trophy: await sharp(trophy).resize(130).png().toBuffer(),
    logo: await sharp(logo).resize(56).png().toBuffer(),
  };
}
let assets: ReturnType<typeof loadAssets> | undefined;

async function crest(readCrest: CrestReader, url: string | null, size: number) {
  const bytes = await readCrest(url);
  if (!bytes) return null;
  try {
    return await sharp(bytes, { limitInputPixels: 512 * 512, failOn: "warning" })
      .resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .timeout({ seconds: 1 })
      .png()
      .toBuffer();
  } catch {
    return null;
  }
}

export async function renderResultGraphic(input: GraphicInput, readCrest: CrestReader) {
  const { format, result } = input;
  const { width, height } = RESULT_GRAPHIC_DIMENSIONS[format];
  const story = format === "story";
  const teams =
    "champion" in result
      ? [result.champion]
      : "rows" in result
        ? result.rows
        : [result.home, result.away];
  const size =
    "champion" in result
      ? championCrestSize(story)
      : "rows" in result
        ? standingCrestSize(story)
        : story
          ? 192
          : 168;
  // Several teams can use the same badge. Decode it once per render, keeping row order.
  const badges = new Map<string, Promise<Buffer | null>>();
  function badge(url: string | null) {
    if (!url) return Promise.resolve(null);
    const pending = badges.get(url);
    if (pending) return pending;
    const image = crest(readCrest, url, size);
    badges.set(url, image);
    return image;
  }
  const [brand, images] = await Promise.all([
    (assets ??= loadAssets().catch((error) => {
      assets = undefined;
      throw error;
    })),
    Promise.all(teams.map((team) => badge(team.crestUrl))),
  ]);
  const layout = resultArtwork(input, brand.font, images.map(Boolean));
  const svg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${layout.svg}</svg>`,
  );
  const png = await sharp(brand.backgrounds[format])
    .composite([
      { input: svg, left: 0, top: 0 },
      { input: brand.logo, ...layout.logo },
      ...(layout.trophy ? [{ input: brand.trophy, ...layout.trophy }] : []),
      ...images.flatMap((image, i) =>
        image ? [{ input: image, left: layout.crests[i]!.left, top: layout.crests[i]!.top }] : [],
      ),
    ])
    .timeout({ seconds: 4 })
    .png({ compressionLevel: 6 })
    .toBuffer();
  if (png.length > RESULT_GRAPHIC_MAX_BYTES) throw new RangeError("Oversized result graphic");
  return { png, fallback: images.some((image, i) => !image && teams[i]?.crestUrl !== null) };
}
