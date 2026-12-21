// EA echoes Origin without Vary. Separate the CDN cache entry for each site
// so a response cached without CORS headers cannot prevent a canvas read.
export function crestCanvasUrl(url: string, origin: string): string {
  const asset = new URL(url);
  asset.searchParams.set("origin", origin);
  return asset.href;
}

// On graphite, a mostly dark crest needs a light backing. Weight by coverage so
// transparent margins and antialiased edges don't outvote the actual artwork.
export function needsLightBacking(rgba: Uint8ClampedArray): boolean {
  let visible = 0;
  let dark = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const alpha = rgba[i + 3]!;
    if (!alpha) continue;
    visible += alpha;
    const luma = 0.2126 * rgba[i]! + 0.7152 * rgba[i + 1]! + 0.0722 * rgba[i + 2]!;
    if (luma < 100) dark += alpha;
  }
  return visible > 0 && dark >= visible * 0.75;
}

// Rows and scoreboards often repeat the same badge. Keep only the decision,
// never image data or a canvas containing a third-party asset.
const decisions = new Map<string, boolean>();
const SAMPLE_SIZE = 24;

export function crestNeedsBacking(image: HTMLImageElement): boolean {
  const url = image.currentSrc || image.src;
  const cached = decisions.get(url);
  if (cached !== undefined) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SAMPLE_SIZE;
  const context = canvas.getContext("2d");
  if (!context) return false;
  try {
    context.drawImage(image, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
    const pixels = context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
    const decision = needsLightBacking(pixels.data);
    if (decisions.size >= 256) decisions.clear();
    decisions.set(url, decision);
    return decision;
  } catch {
    // A cross-origin image can be displayable even when pixel reads are blocked.
    return false;
  }
}
