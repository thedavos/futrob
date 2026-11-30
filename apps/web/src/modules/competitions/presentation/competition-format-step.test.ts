import { describe, expect, it } from "vite-plus/test";
import {
  encounterResolutionCaption,
  matchesPerEncounterSummary,
  roundRobinNotice,
  seriesNotice,
  swissNotice,
} from "./competition-format-copy.ts";
import { createTranslator } from "@/shared/presentation/i18n/translate.ts";

const es = createTranslator("es");

describe("format structure copy", () => {
  it("describes how many matches resolve an encounter", () => {
    expect(encounterResolutionCaption(es, 1)).toBe(
      "Cada enfrentamiento se resuelve en un partido.",
    );
    expect(encounterResolutionCaption(es, 2)).toBe(
      "Cada enfrentamiento se resuelve en 2 partidos.",
    );
  });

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

  it("names the matches per encounter for the active format", () => {
    expect(matchesPerEncounterSummary(es, "league", 2, null)).toBe("2 partidos");
    expect(matchesPerEncounterSummary(es, "knockout", null, 1)).toBe("1 partido");
    expect(matchesPerEncounterSummary(es, "groups-knockout", 2, 2)).toBe("2 partidos");
    expect(matchesPerEncounterSummary(es, "groups-knockout", 1, 2)).toBe(
      "Grupos 1 partido · Eliminación 2 partidos",
    );
    expect(matchesPerEncounterSummary(es, "league-playoffs", 1, 2)).toBe(
      "Liga 1 partido · Playoffs 2 partidos",
    );
  });

  it("explains a Swiss round without legs and names only its one stage", () => {
    expect(matchesPerEncounterSummary(es, "swiss", 2, null)).toBe("2 partidos");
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
    expect(matchesPerEncounterSummary(en, "league-playoffs", 1, 2)).toBe(
      "League 1 match · Playoffs 2 matches",
    );
    expect(seriesNotice(en, 1)).toBe("Each tie is decided in one match.");
  });
});
