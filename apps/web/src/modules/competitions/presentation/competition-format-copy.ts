import type { CompetitionFormatDto } from "@futrob/api-contracts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";

export type Legs = "single" | "double";

export function matchesPerEncounterLabel(t: Translator, matches: 1 | 2): string {
  return t("competitions.setup.format.matches", { count: matches });
}

export function matchesPerEncounterSummary(
  t: Translator,
  format: CompetitionFormatDto,
  regular: 1 | 2 | null,
  knockout: 1 | 2 | null,
): string {
  if (format === "league" || format === "swiss") {
    return regular === null ? "—" : matchesPerEncounterLabel(t, regular);
  }
  if (format === "knockout") {
    return knockout === null ? "—" : matchesPerEncounterLabel(t, knockout);
  }
  if (regular === null || knockout === null) return "—";
  if (regular === knockout) return matchesPerEncounterLabel(t, regular);
  return t("competitions.setup.format.matchesSplit", {
    opening: t(
      format === "groups-knockout"
        ? "competitionRules.stage.groups"
        : "competitionRules.stage.league",
    ),
    regular: matchesPerEncounterLabel(t, regular),
    closing: t(
      format === "league-playoffs"
        ? "competitionRules.stage.playoffs"
        : "competitionRules.stage.knockout",
    ),
    knockout: matchesPerEncounterLabel(t, knockout),
  });
}

export function encounterResolutionCaption(t: Translator, matches: 1 | 2): string {
  return t(
    matches === 1
      ? "competitions.setup.format.resolution.one"
      : "competitions.setup.format.resolution.two",
  );
}

export function roundRobinNotice(t: Translator, legs: Legs, matches: 1 | 2): string {
  if (legs === "single") {
    return t(
      matches === 1
        ? "competitions.setup.format.roundRobin.singleOne"
        : "competitions.setup.format.roundRobin.singleTwo",
    );
  }
  return t(
    matches === 1
      ? "competitions.setup.format.roundRobin.doubleOne"
      : "competitions.setup.format.roundRobin.doubleTwo",
  );
}

export function swissNotice(t: Translator, matches: 1 | 2): string {
  return t(
    matches === 1
      ? "competitions.setup.format.swissNotice.one"
      : "competitions.setup.format.swissNotice.two",
  );
}

export function seriesNotice(t: Translator, matches: 1 | 2): string {
  return t(
    matches === 1 ? "competitions.setup.format.series.one" : "competitions.setup.format.series.two",
  );
}
