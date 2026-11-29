import { describe, expect, it } from "vite-plus/test";
import { localizedHead, rootLocaleFromMatches } from "./localized-head.ts";

describe("localizedHead", () => {
  it("resolves the root match locale and falls back to the default locale", () => {
    expect(rootLocaleFromMatches([{ loaderData: "en" }])).toBe("en");
    expect(rootLocaleFromMatches([{ loaderData: "es" }])).toBe("es");
    expect(rootLocaleFromMatches([{ loaderData: "fr" }])).toBe("es");
    expect(rootLocaleFromMatches([{ loaderData: { unexpected: true } }])).toBe("es");
    expect(rootLocaleFromMatches([])).toBe("es");
  });

  it("builds a localized document title from the root match", () => {
    const head = localizedHead("profile.title");
    const esHead = head({ matches: [{ loaderData: "es" }] });
    const enHead = head({ matches: [{ loaderData: "en" }] });
    expect(esHead.meta[0]?.title).toContain("| Futrob");
    expect(enHead.meta[0]?.title).toContain("| Futrob");
    expect(esHead.meta[0]?.title).not.toBe(enHead.meta[0]?.title);
  });
});
