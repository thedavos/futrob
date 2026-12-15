import type { Font } from "opentype.js";
import { encode } from "uqr";
import { oklchToHex, PALETTE } from "@futrob/ui-tokens";
export const ink = oklchToHex(PALETTE["graphite-deep"]);
export const paper = oklchToHex(PALETTE["white-cool"]);
export const muted = oklchToHex(PALETTE["gray-light"]);
export const lime = oklchToHex(PALETTE.lime);

export function teamInitials(name: string) {
  const words = name.trim().split(/\s+/);
  const initials = (
    words.length > 1
      ? words
          .slice(0, 2)
          .map((word) => Array.from(word)[0])
          .join("")
      : Array.from(name).slice(0, 2).join("")
  ).toUpperCase();

  return initials;
}

// Work in glyph advances, never splitting a grapheme. Prefer breaking between words.
function fit(font: Font, value: string, width: number, start: number, minimum: number) {
  const text = value.slice(0, 256).normalize("NFC").trim().replace(/\s+/g, " ");
  const chars = Array.from(new Intl.Segmenter().segment(text), (part) => part.segment);
  for (let size = start; size >= minimum; size -= 2) {
    const measure = (line: string) => font.getAdvanceWidth(line, size);
    if (measure(text) <= width) return { lines: [text], size };
    let split = 0;
    let word = 0;
    while (split < chars.length && measure(chars.slice(0, split + 1).join("")) <= width) {
      if (chars[split] === " ") word = split;
      split++;
    }
    if (word) split = word;
    const first = chars.slice(0, split).join("").trimEnd();
    const rest = chars.slice(split).join("").trimStart();
    if (measure(rest) <= width && (word || !text.includes(" ") || size === minimum))
      return { lines: [first, rest], size };
    if (size === minimum) {
      let end = 0;
      const tail = chars.slice(split + (word === split ? 1 : 0));
      while (end < tail.length && measure(tail.slice(0, end + 1).join("") + "…") <= width) end++;
      return { lines: [first, tail.slice(0, end).join("").trimEnd() + "…"], size };
    }
  }
  throw new RangeError("Invalid graphic text size");
}

function qr(url: string, right: number, bottom: number, maxSize: number, maxStep = Infinity) {
  const { data, size } = encode(url, { ecc: "M", border: 4 });
  // Six source pixels per module stay integral at 540 and 360 px after forwarding.
  const step = Math.min(maxStep, Math.floor(maxSize / size));
  const side = step * size;
  const dots = data
    .flatMap((line, y) => line.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : "")))
    .join("");
  return `<g transform="translate(${right - side} ${bottom - side}) scale(${step})"><rect width="${size}" height="${size}" fill="${paper}"/><path d="${dots}" fill="${ink}"/></g>`;
}

/** Only paths made from the bundled font reach SVG. Names and URLs are never markup. */
export function graphicCanvas(font: Font, story: boolean) {
  const edge = story ? 84 : 72;
  const bottom = story ? 1600 : 1254;
  const paths: string[] = [];
  function line(
    value: string,
    x: number,
    y: number,
    size: number,
    color = paper,
    align: "center" | "left" = "center",
  ) {
    const start = align === "left" ? x : x - font.getAdvanceWidth(value, size) / 2;
    paths.push(`<path fill="${color}" d="${font.getPath(value, start, y, size).toPathData(2)}"/>`);
  }
  function title(
    text: string,
    x: number,
    y: number,
    width: number,
    start: number,
    align: "center" | "left" = "center",
    minimum = 36,
  ) {
    const { lines, size } = fit(font, text, width, start, minimum);
    lines.forEach((value, i) =>
      line(
        value,
        x,
        y + (i - (lines.length - 1) / 2) * size * 1.08 + size * 0.35,
        size,
        paper,
        align,
      ),
    );
  }
  paths.push(`<rect width="100%" height="100%" fill="${ink}" fill-opacity=".34"/>`);

  function footer(url: string, scan: string, largeQr: boolean) {
    const divider = largeQr ? bottom - 330 : story ? 1361 : 975;
    paths.push(
      `<path d="M${edge} ${divider}H${1080 - edge}" stroke="${muted}" stroke-opacity=".4" stroke-width="2"/>`,
    );
    line("Futrob", edge + 76, bottom - 139, 60, paper, "left");
    line(scan, edge, bottom - 71, 36, muted, "left");
    const host = new URL(url).host;
    line(
      host,
      edge,
      bottom - 15,
      Math.min(44, (largeQr ? 560 : 610) / font.getAdvanceWidth(host, 1)),
      lime,
      "left",
    );
    paths.push(
      qr(url, 1080 - edge, bottom, largeQr ? 318 : story ? 216 : 264, largeQr ? 6 : undefined),
    );

    return { logo: { left: edge, top: bottom - 194 }, svg: paths.join("") };
  }
  return { line, title, paths, edge, bottom, footer };
}
