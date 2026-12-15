import { initialsFromName } from "@/shared/presentation/initials-from-name.ts";
import { encode } from "uqr";
import { oklchToHex, PALETTE } from "@futrob/ui-tokens";
import background from "@/assets/background-match.webp";
import type { GraphicProps } from "./use-result-graphic.ts";

export type PosterFrame = {
  readonly dense: boolean;
  readonly competitionName: string;
  readonly title: string;
  readonly subtitle: string;
  readonly detail: string | undefined;
  readonly scan: string;
  readonly url: string;
  readonly format: GraphicProps["format"];
  readonly draw: (ctx: Pen, edge: number, top: number, bottom: number) => void;
};

export type Pen = CanvasRenderingContext2D;
export const ink = oklchToHex(PALETTE["graphite-deep"]);
export const panel = oklchToHex(PALETTE.charcoal);
export const line = oklchToHex(PALETTE.slate);
export const white = oklchToHex(PALETTE["white-cool"]);
export const muted = oklchToHex(PALETTE["gray-light"]);
export const lime = oklchToHex(PALETTE.lime);
const font = (size: number, weight = 700) => `${weight} ${size}px "Satoshi Variable", sans-serif`;

export function label(
  ctx: Pen,
  text: string,
  x: number,
  y: number,
  size: number,
  width: number,
  color = white,
  align: CanvasTextAlign = "center",
  weight = 700,
) {
  ctx.font = font(size, weight);
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y, width);
}

function shield(ctx: Pen, team: string, x: number, y: number, size: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 72, size / 72);
  ctx.beginPath();
  ctx.moveTo(0, -37);
  ctx.lineTo(32, -29);
  ctx.lineTo(32, -1);
  ctx.quadraticCurveTo(32, 23, 0, 37);
  ctx.quadraticCurveTo(-32, 23, -32, -1);
  ctx.lineTo(-32, -29);
  ctx.closePath();
  ctx.fillStyle = ink;
  ctx.fill();
  ctx.strokeStyle = muted;
  ctx.lineWidth = 2;
  ctx.stroke();
  label(ctx, initialsFromName(team), 0, -2, 27, 48);
  ctx.restore();
}

export function drawTeamCrest(
  ctx: Pen,
  team: string,
  crest: HTMLImageElement | null | undefined,
  x: number,
  y: number,
  size: number,
) {
  if (crest) {
    // Give transparent, dark club marks a neutral backing on graphite.
    ctx.fillStyle = white;
    ctx.beginPath();
    ctx.arc(x, y, size * 0.55, 0, Math.PI * 2);
    ctx.fill();
    const ratio = size / Math.max(crest.naturalWidth, crest.naturalHeight);
    const w = crest.naturalWidth * ratio;
    const h = crest.naturalHeight * ratio;
    ctx.drawImage(crest, x - w / 2, y - h / 2, w, h);
  } else shield(ctx, team, x, y, size);
}

// Split on words first. Fit unbroken aliases and keep the full names in the accessible caption.
export function nameLines(
  ctx: Pen,
  name: string,
  x: number,
  y: number,
  size: number,
  width: number,
  align: "left" | "right",
  height = Infinity,
) {
  const text = name.trim().replace(/\s+/g, " ");
  ctx.font = font(size);
  if (ctx.measureText(text).width <= width * 1.13) {
    label(ctx, text, x, y, size, width, white, align);
    return;
  }
  const chars = Array.from(new Intl.Segmenter().segment(text), (part) => part.segment);
  let split = Math.ceil(chars.length / 2);
  let best = Infinity;
  for (const [i, ch] of chars.entries()) {
    if (ch !== " ") continue;
    const distance = Math.abs(i - chars.length / 2);
    if (distance < best) {
      best = distance;
      split = i;
    }
  }
  let rows = [chars.slice(0, split).join("").trim(), chars.slice(split).join("").trim()];
  // Reserve a third line for long club names before abbreviating them.
  if (rows.some((row) => ctx.measureText(row).width > width * 1.5)) {
    const wrapped = [""];
    for (const word of text.split(" ")) {
      const next = (wrapped.at(-1) + " " + word).trim();
      if (wrapped.at(-1) && ctx.measureText(next).width > width * 1.4) wrapped.push(word);
      else wrapped[wrapped.length - 1] = next;
    }
    if (wrapped.length === 3) rows = wrapped;
  }
  const scale = Math.min(1, width / Math.max(...rows.map((row) => ctx.measureText(row).width)));
  const fitted = Math.min(
    height / (rows.length * 1.08),
    size * Math.min(rows.length === 3 ? 0.8 : 1, Math.max(0.72, scale)),
  );
  ctx.font = font(fitted);
  for (const [i, row] of rows.entries()) {
    let value = row;
    if (ctx.measureText(value).width > width * 1.22) {
      const parts = Array.from(new Intl.Segmenter().segment(row), (part) => part.segment);
      while (parts.length && ctx.measureText(parts.join("") + "…").width > width) parts.pop();
      value = parts.join("") + "…";
    }
    label(
      ctx,
      value,
      x,
      y + (i - (rows.length - 1) / 2) * fitted * 1.06,
      fitted,
      width,
      white,
      align,
    );
  }
}

function drawPoster(ctx: Pen, poster: PosterFrame, art: HTMLImageElement, logo: HTMLImageElement) {
  const { url, competitionName, detail } = poster;
  const story = poster.format === "story";
  const edge = story ? 84 : 72;
  const top = story ? 250 : 96;
  const bottom = story ? 1596 : 1254;
  const height = ctx.canvas.height;
  ctx.fillStyle = ink;
  ctx.fillRect(0, 0, 1080, height);
  const w = (height * art.naturalWidth) / art.naturalHeight;
  ctx.globalAlpha = 0.5;
  ctx.drawImage(art, (1080 - w) / 2, 0, w, height);
  ctx.globalAlpha = 1;
  ctx.textBaseline = "middle";
  const qr = encode(url, { ecc: "M", border: 4 });
  // Six pixels per module keep edges aligned at half and third size after forwarding.
  const step = Math.min(6, Math.floor(330 / qr.size));
  const side = qr.size * step;
  const width = 1080 - 2 * edge - side - 28;
  const qrTop = poster.dense ? top : bottom - side;
  if (poster.dense) {
    // Share the header with the QR to keep the full remaining safe area for rows.
    const head = Math.max(side, 260);
    ctx.drawImage(logo, edge, top, 38, 43);
    label(ctx, "Futrob", edge + 46, top + 22, 37, 130, white, "left");
    label(ctx, competitionName, edge + width, top + 22, 34, width - 190, white, "right");
    label(ctx, poster.title, edge, top + head * 0.35, 80, width, white, "left");
    label(ctx, poster.subtitle, edge, top + head * (detail ? 0.57 : 0.64), 34, width, lime, "left");
    if (detail) label(ctx, detail, edge, top + head * 0.74, 30, width, white, "left");
    const scanY = top + head - 20;
    label(ctx, new URL(url).host, edge, scanY, 36, width * 0.4, lime, "left");
    label(ctx, poster.scan, edge + width, scanY, 30, width * 0.56, muted, "right", 500);
    poster.draw(ctx, edge, top + head + 20, bottom);
  } else {
    ctx.drawImage(logo, edge, top, 48, 54);
    label(ctx, "Futrob", edge + 59, top + 27, 48, 181, white, "left");
    label(ctx, competitionName, 1080 - edge, top + 27, 43, 660, white, "right");
    ctx.fillStyle = line;
    ctx.fillRect(edge, top + 85, 1080 - 2 * edge, 2);
    const titleY = top + (story ? 186 : 161);
    label(ctx, poster.title, edge, titleY, story ? 122 : 108, 540, white, "left");
    label(ctx, poster.subtitle, 1080 - edge, titleY + 11, 35, 348, lime, "right");
    const divider = bottom - side - 22;
    poster.draw(ctx, edge, top + (story ? 290 : 246), divider - 19);
    ctx.fillStyle = line;
    ctx.fillRect(edge, divider, 1080 - 2 * edge, 2);
    const footerY = bottom - side / 2;
    if (detail) label(ctx, detail, edge, footerY - 71, 31, width, white, "left");
    label(ctx, poster.scan, edge, footerY + (detail ? -10 : -34), 35, width, muted, "left", 500);
    label(ctx, new URL(url).host, edge, footerY + (detail ? 58 : 40), 57, width, lime, "left");
  }
  ctx.fillStyle = white;
  ctx.fillRect(1080 - edge - side, qrTop, side, side);
  ctx.fillStyle = ink;
  qr.data.forEach((row, y) =>
    row.forEach((on, x) => {
      if (on) ctx.fillRect(1080 - edge - side + x * step, qrTop + y * step, step, step);
    }),
  );
}

async function loadArt(src: string) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

// Canvas draws brand artwork, public text and verified public crests loaded with anonymous CORS.
export async function renderPoster(poster: PosterFrame, signal: AbortSignal) {
  const [art, logo] = await Promise.all([
    loadArt(background),
    loadArt("/logo.svg"),
    document.fonts.load(font(44)),
    document.fonts.load(font(35, 500)),
  ]);
  signal.throwIfAborted();
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = poster.format === "story" ? 1920 : 1350;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  drawPoster(ctx, poster, art, logo);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (value) => (value ? resolve(value) : reject(new Error("PNG unavailable"))),
      "image/png",
    ),
  );
  signal.throwIfAborted();
  return new Uint8Array(await blob.arrayBuffer());
}
