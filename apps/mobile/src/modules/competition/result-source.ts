import type { AccessibleCompetitionDto, CompetitionDto } from "@futrob/api-contracts";
import type { MobileLanguage } from "@/modules/identity/mobile-copy";

type ResultSource = CompetitionDto["resultSource"];

const copy = {
  es: {
    title: "Fuente de resultados",
    short: "Resultados",
    source: { "ea-clubs": "Automático (EA Clubs)", manual: "Manual" },
  },
  en: {
    title: "Result source",
    short: "Results",
    source: { "ea-clubs": "Automatic (EA Clubs)", manual: "Manual" },
  },
} satisfies Record<
  MobileLanguage,
  { title: string; short: string; source: Record<ResultSource, string> }
>;

/** Where a competition's results come from, worded alike wherever a competition is shown. */
export function resultSourceCopy(language: MobileLanguage, source: ResultSource) {
  const { title, short, source: names } = copy[language];
  const value = names[source];
  return { title, value, line: `${short}: ${value}` };
}

/**
 * Whether every competition the player is currently in types its results by hand, so an EA
 * account or club would do nothing for them. Someone in no competition may still want EA.
 */
export function playsOnlyManual(competitions: readonly AccessibleCompetitionDto[]): boolean {
  const active = competitions.filter(
    ({ role, competition }) =>
      role !== "staff" && competition.status !== "finished" && competition.status !== "archived",
  );
  return (
    active.length > 0 && active.every(({ competition }) => competition.resultSource === "manual")
  );
}

/**
 * Whether every competition the player has participated in (active or finished) is manual, so
 * their official statistics screen should not be replaced by an EA prerequisite after seasons end.
 */
export function hasOnlyManualHistory(competitions: readonly AccessibleCompetitionDto[]): boolean {
  const played = competitions.filter(({ role }) => role !== "staff");
  return (
    played.length > 0 && played.every(({ competition }) => competition.resultSource === "manual")
  );
}

/** Whether the player participates or has participated in at least one manual competition. */
export function hasManualCompetition(competitions: readonly AccessibleCompetitionDto[]): boolean {
  return competitions.some(
    ({ role, competition }) => role !== "staff" && competition.resultSource === "manual",
  );
}
