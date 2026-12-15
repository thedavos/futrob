import { isEaClubCrestUrl } from "@futrob/ea-clubs";

// Like ClubCrestAvatar, display only the already published static asset. Anonymous
// CORS is required for a readable canvas. A broken image affects only its own team.
function loadCrest(url: string, signal: AbortSignal) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    const timer = window.setTimeout(cancel, 3000);
    image.crossOrigin = "anonymous";
    image.referrerPolicy = "no-referrer";
    function finish(value: HTMLImageElement | null) {
      window.clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      image.onload = image.onerror = null;
      if (!value) image.removeAttribute("src");
      resolve(value);
    }
    function cancel() {
      finish(null);
    }
    image.onload = () => finish(image.naturalWidth && image.naturalHeight ? image : null);
    image.onerror = cancel;
    signal.addEventListener("abort", cancel, { once: true });
    // The CDN echoes Origin without Vary. Keep an anonymous canvas request from
    // reusing another site's CORS headers, even when the same crest is cached.
    const asset = new URL(url);
    asset.searchParams.set("origin", window.location.origin);
    image.src = asset.href;
  });
}

export function createCrestLoader(signal: AbortSignal) {
  const images = new Map<string, Promise<HTMLImageElement | null>>();
  const fallback = Promise.resolve(null);
  function crest(url: string | null) {
    if (signal.aborted || !url || !isEaClubCrestUrl(url)) return fallback;
    const cached = images.get(url);
    if (cached) return cached;
    const image = loadCrest(url, signal);
    images.set(url, image);
    return image;
  }

  return crest;
}
