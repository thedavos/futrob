import { describe, expect, it } from "vite-plus/test";
import {
  buildEaClubCrestUrl,
  isEaClubCrestUrl,
  crestAssetIdFromCustomKit,
  parseEaCrestAssetId,
} from "./crest-url.ts";

describe("buildEaClubCrestUrl", () => {
  it("builds the FC26 crest CDN URL", () => {
    expect(buildEaClubCrestUrl("fc26", "99160122")).toBe(
      "https://eafc26.content.easports.com/fc/fltOnlineAssets/26E4D4D6-8DBB-4A9A-BD99-9C47D3AA341D/2026/fcweb/crests/256x256/l99160122.png",
    );
  });

  it("builds the FC27 crest CDN URL", () => {
    expect(buildEaClubCrestUrl("fc27", "99160122")).toBe(
      "https://eafc27.content.easports.com/fc/fltOnlineAssets/27A3C9F1-6B2E-4D7A-8C1F-2E9B5A4D6C7E/2027/fcweb/crests/256x256/l99160122.png",
    );
    expect(buildEaClubCrestUrl(" FC27 ", "99160122")).toBe(buildEaClubCrestUrl("fc27", "99160122"));
  });

  it("returns null for missing id or unknown edition", () => {
    expect(buildEaClubCrestUrl("fc27", null)).toBeNull();
    expect(buildEaClubCrestUrl("fc26", null)).toBeNull();
    expect(buildEaClubCrestUrl("fc26", "  ")).toBeNull();
    expect(buildEaClubCrestUrl("fc99", "99160122")).toBeNull();
    expect(buildEaClubCrestUrl("constructor", "99160122")).toBeNull();
  });

  it("normalizes editions written with a space or in upper case", () => {
    const expected = buildEaClubCrestUrl("fc26", "99160122");
    expect(expected).not.toBeNull();
    expect(buildEaClubCrestUrl("FC 26", "99160122")).toBe(expected);
    expect(buildEaClubCrestUrl(" Fc 26 ", "99160122")).toBe(expected);
  });

  it("rejects crest ids that are not decimal asset ids", () => {
    for (const id of ["99160122.png", "../l1", "1 2", "12a", "-1", "１２", "1".repeat(21)]) {
      expect(buildEaClubCrestUrl("fc26", id)).toBeNull();
      expect(parseEaCrestAssetId(id)).toBeNull();
    }
    expect(parseEaCrestAssetId(" 99160122 ")).toBe("99160122");
  });

  it("reads crestAssetId from customKit", () => {
    expect(crestAssetIdFromCustomKit({ crestAssetId: "99160122" })).toBe("99160122");
    expect(crestAssetIdFromCustomKit({ crestAssetId: "javascript:alert(1)" })).toBeNull();
    expect(crestAssetIdFromCustomKit(undefined)).toBeNull();
  });
});

it("only accepts the exact public CDN asset for its edition", () => {
  const url = buildEaClubCrestUrl("fc26", "123")!;
  expect(isEaClubCrestUrl(url)).toBe(true);
  for (const other of [
    url + "?extra=1",
    url.replace("26.", "25."),
    url.replace("easports.com", "example.org"),
    url.replace("l123", "../l123"),
  ]) {
    expect(isEaClubCrestUrl(other)).toBe(false);
  }
});
