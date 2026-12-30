import type { Translator } from "@/shared/presentation/i18n/translate.ts";

export type Legs = "single" | "double";

export function matchesPerEncounterLabel(t: Translator, matches: 1 | 2): string {
  return t("competitions.setup.format.matches", { count: matches });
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
