import { describe, expect, it } from "vite-plus/test";
import { roundRobinNotice, seriesNotice, swissNotice } from "./competition-format-copy.ts";
import { createTranslator } from "@/shared/presentation/i18n/translate.ts";

const es = createTranslator("es");

describe("format structure copy", () => {
  it("describes how often teams meet and how each meeting is played", () => {
    expect(roundRobinNotice(es, "single", 1)).toBe(
      "Cada equipo se enfrenta una vez a cada rival, en un partido.",
    );
    expect(roundRobinNotice(es, "single", 2)).toBe(
      "Cada equipo se enfrenta una vez a cada rival. Ese enfrentamiento se juega en 2 partidos.",
    );
    expect(roundRobinNotice(es, "double", 1)).toBe(
      "Cada equipo se enfrenta dos veces a cada rival, de local y de visitante. Cada enfrentamiento es un partido.",
    );
    expect(roundRobinNotice(es, "double", 2)).toBe(
      "Cada equipo se enfrenta dos veces a cada rival, de local y de visitante. Cada enfrentamiento se juega en 2 partidos.",
    );
  });

  it("explains a Swiss round without legs and names only its one stage", () => {
    expect(swissNotice(es, 1)).toContain("nadie repite rival");
    expect(swissNotice(es, 2)).toContain("2 partidos");
    expect(swissNotice(es, 1)).not.toContain("vuelta");
  });

  it("describes a knockout series from the match count", () => {
    expect(seriesNotice(es, 1)).toBe("Cada serie se decide en un partido.");
    expect(seriesNotice(es, 2)).toBe("Cada serie se decide en 2 partidos.");
  });

  it("renders the same copy in English", () => {
    const en = createTranslator("en");
    expect(seriesNotice(en, 1)).toBe("Each tie is decided in one match.");
  });
});
