/** Check the actual file set. Support for one PNG does not imply support for several. */
export function canShareData(data: ShareData) {
  try {
    if (!navigator.share) return false;
    return navigator.canShare ? navigator.canShare(data) : !data.files;
  } catch {
    return false;
  }
}

/** Keep every attachment and choose the richest combination before the user's tap. */
export function prepareImageShare(data: Required<ShareData>): ShareData | null {
  const { files, text, url } = data;
  const images = { files };
  // A text-only browser can ignore unknown fields and accept a mixed payload.
  if (!files.length || !canShareData(images)) return null;
  const candidates: ShareData[] = [
    data,
    { files, text, url },
    { files, text: text + "\n\n" + url },
    { files, url },
  ];
  return candidates.find(canShareData) ?? images;
}

export function imageShareHint(payload: ShareData | null) {
  if (!payload || payload.text) return null;
  if (payload.url) return "portal.resultShare.linkOnly";
  return payload.files?.length === 1
    ? "portal.resultShare.imageOnly"
    : "portal.resultShare.imagesOnly";
}

/** Called synchronously from the button so Web Share retains user activation. */
export async function shareData(data: ShareData): Promise<"cancelled" | "shareFailed" | null> {
  try {
    await navigator.share(data);
    return null;
  } catch (error) {
    return (error instanceof DOMException || error instanceof Error) && error.name === "AbortError"
      ? "cancelled"
      : "shareFailed";
  }
}

export function preparePng(
  blob: Blob | null,
  name: string,
  title: string,
  text: string,
  url: string,
) {
  if (!blob || !navigator.share) return null;
  try {
    const file = new File([blob], name, { type: blob.type });
    return prepareImageShare({ files: [file], title, text, url });
  } catch {
    return null;
  }
}

export function canCopyPng() {
  if (!navigator.clipboard?.write || !globalThis.ClipboardItem) return false;
  return ClipboardItem.supports?.("image/png") ?? true;
}
