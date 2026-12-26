import { describe, expect, it } from "vite-plus/test";
import { rootLocaleFromMatches } from "./localized-head.ts";

describe("localizedHead", () => {
  it("resolves the root match locale and falls back to the default locale", () => {
    expect(rootLocaleFromMatches([{ loaderData: "en" }])).toBe("en");
    expect(rootLocaleFromMatches([{ loaderData: "es" }])).toBe("es");
    expect(rootLocaleFromMatches([{ loaderData: "fr" }])).toBe("es");
    expect(rootLocaleFromMatches([{ loaderData: { unexpected: true } }])).toBe("es");
    expect(rootLocaleFromMatches([])).toBe("es");
  });
});
