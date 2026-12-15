import type { ClockPort } from "@futrob/shared-kernel";
import type { GraphicInput } from "./result-artwork.ts";

export interface ResultGraphicRenderer {
  render(input: GraphicInput): Promise<{ png: Buffer; fallback: boolean }>;
}

// Bump when the graphic template, graphics assets, font or localized copy changes.
const RESULT_GRAPHIC_TEMPLATE = "satoshi-bold-v2";
const MAX_BYTES = 32 * 1024 * 1024;
const MAX_ENTRIES = 64;
const MAX_RENDERS = 2;
type Output = Awaited<ReturnType<ResultGraphicRenderer["render"]>>;
type Cached = Output & { expires: number };

/** This cache owns pixels only. The caller checks the current publication before and after use. */
export class ResultGraphics {
  readonly template = RESULT_GRAPHIC_TEMPLATE;
  private readonly cache = new Map<string, Cached>();
  private readonly active = new Map<string, Promise<Output>>();
  private bytes = 0;
  private windowStart = 0;
  private requests = 0;
  constructor(
    private readonly renderer: ResultGraphicRenderer,
    private readonly clock: ClockPort,
  ) {}

  // A process ceiling also bounds direct anonymous API traffic that skips the web BFF.
  admit() {
    const now = this.clock.now().getTime();
    if (now - this.windowStart >= 1000) {
      this.windowStart = now;
      this.requests = 0;
    }
    return ++this.requests <= 30;
  }

  private key(input: GraphicInput) {
    // version includes the scoped reference, revision, names, destination, crest descriptors and scores.
    return [
      this.template,
      "champion" in input.result
        ? "champion"
        : "rows" in input.result
          ? "standings"
          : "scheduledStartAt" in input.result
            ? "fixture"
            : "result",
      input.result.version,
      input.format,
      input.locale,
    ].join("/");
  }

  discard(input: GraphicInput) {
    const key = this.key(input);
    const entry = this.cache.get(key);
    if (entry) {
      this.cache.delete(key);
      this.bytes -= entry.png.byteLength;
    }
  }

  async get(input: GraphicInput) {
    const key = this.key(input);
    const cached = this.cache.get(key);
    if (cached) {
      this.cache.delete(key);
      if (cached.expires > this.clock.now().getTime()) {
        this.cache.set(key, cached);
        return { png: cached.png, fallback: cached.fallback, cache: "hit" };
      }
      this.bytes -= cached.png.byteLength;
    }
    const pending = this.active.get(key);
    if (pending) return { ...(await pending), cache: "joined" };
    if (this.active.size >= MAX_RENDERS) return null;
    const work = this.renderer.render(input);
    this.active.set(key, work);
    try {
      const output = await work;
      // Retry a transiently unavailable crest sooner than a complete graphic.
      const expires = this.clock.now().getTime() + (output.fallback ? 15000 : 300000);
      this.cache.set(key, { ...output, expires });
      this.bytes += output.png.byteLength;
      for (const [oldKey, entry] of this.cache) {
        if (this.cache.size <= MAX_ENTRIES && this.bytes <= MAX_BYTES) break;
        this.cache.delete(oldKey);
        this.bytes -= entry.png.byteLength;
      }
      return { ...output, cache: "miss" };
    } finally {
      this.active.delete(key);
    }
  }
}
