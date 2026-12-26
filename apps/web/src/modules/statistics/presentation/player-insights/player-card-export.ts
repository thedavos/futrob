import { isEaClubCrestUrl } from "@futrob/ea-clubs";
import { crestCanvasUrl, crestNeedsBacking } from "@/shared/presentation/crest-contrast.ts";
import { CARD_FONT, type CardCrest } from "./player-card-art.ts";

/**
 * The crest as an image a canvas may export, or `null` so the card draws the initials. The
 * export never waits for it: a refused or slow CDN only costs the crest.
 */
export function loadCardCrest(url: string | null): Promise<CardCrest | null> {
  if (url === null || !isEaClubCrestUrl(url)) return Promise.resolve(null);
  return new Promise((resolve) => {
    const image = new Image();
    // Without CORS the image would taint the canvas and block `toBlob`.
    image.crossOrigin = "anonymous";
    image.referrerPolicy = "no-referrer";
    image.addEventListener("load", () => resolve({ image, backed: crestNeedsBacking(image) }));
    image.addEventListener("error", () => resolve(null));
    image.src = crestCanvasUrl(url, window.location.origin);
  });
}

/** Self-hosted Satoshi; without the Font Loading API the card keeps the system font. */
export async function loadCardFonts(): Promise<void> {
  if (!("fonts" in document)) return;
  await Promise.allSettled(
    [500, 700].map((weight) => document.fonts.load(`${weight} 48px ${CARD_FONT}`)),
  );
}

export function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("the canvas produced no image"))),
      "image/png",
    );
  });
}

/** `futrob-<gamertag>.png` with only letters and digits any file system accepts. */
export function cardFileName(gamertag: string): string {
  const slug = gamertag
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
  return slug ? `futrob-${slug}.png` : "futrob-player.png";
}

export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  URL.revokeObjectURL(url);
}

export type ShareOutcome = "shared" | "dismissed" | "downloaded";

/** Opens the native share sheet with the image, or downloads it where files cannot be shared. */
export async function shareOrDownload(file: File, title: string): Promise<ShareOutcome> {
  const data = { files: [file], title };
  if ("share" in navigator && "canShare" in navigator && navigator.canShare(data)) {
    try {
      await navigator.share(data);
      return "shared";
    } catch (error) {
      // Closing the sheet is a choice, not a failure.
      if (error instanceof DOMException && error.name === "AbortError") return "dismissed";
    }
  }
  downloadFile(file);
  return "downloaded";
}
