const EA_CLUB_CREST_CDN_BY_EDITION: ReadonlyMap<string, string> = new Map([
  [
    "fc27",
    "https://eafc27.content.easports.com/fc/fltOnlineAssets/27A3C9F1-6B2E-4D7A-8C1F-2E9B5A4D6C7E/2027",
  ],
  [
    "fc26",
    "https://eafc26.content.easports.com/fc/fltOnlineAssets/26E4D4D6-8DBB-4A9A-BD99-9C47D3AA341D/2026",
  ],
  [
    "fc25",
    "https://eafc25.content.easports.com/fc/fltOnlineAssets/25E4CDAE-799B-45BE-B257-667FDCDE8044/2025",
  ],
]);

/** EA crest asset ids are decimal numbers; anything else never reaches a URL. */
const CREST_ASSET_ID = /^[0-9]{1,20}$/;

/** A crest asset id in EA's format, trimmed, or null. */
export function parseEaCrestAssetId(value: string | null | undefined): string | null {
  const id = value?.trim();
  return id && CREST_ASSET_ID.test(id) ? id : null;
}

/** `"FC 26"`, `" fc26 "` and `"FC26"` all name the same edition. */
function editionKey(gameEdition: string): string {
  return gameEdition.replace(/\s+/g, "").toLowerCase();
}

export function buildEaClubCrestUrl(
  gameEdition: string,
  crestAssetId: string | null | undefined,
): string | null {
  const id = parseEaCrestAssetId(crestAssetId);
  if (!id) return null;
  const baseUrl = EA_CLUB_CREST_CDN_BY_EDITION.get(editionKey(gameEdition));
  if (!baseUrl) return null;
  return `${baseUrl}/fcweb/crests/256x256/l${id}.png`;
}

/** Only a canonical public crest asset, without extra path segments or query data. */
export function isEaClubCrestUrl(url: string): boolean {
  const match = /^https:\/\/eafc(\d{2})\.content\.easports\.com\/.+\/l(\d+)\.png$/.exec(url);
  return !!match && buildEaClubCrestUrl("fc" + match[1], match[2]) === url;
}

/** The club's own crest from `customKit`, never the real-team `TEAM` fallback of match payloads. */
export function crestAssetIdFromCustomKit(
  customKit: { readonly crestAssetId?: string } | null | undefined,
): string | null {
  return parseEaCrestAssetId(customKit?.crestAssetId);
}
