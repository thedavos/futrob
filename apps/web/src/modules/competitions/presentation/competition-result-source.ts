import type { CompetitionDto, CompetitionStatusDto } from "@futrob/api-contracts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";

export type CompetitionResultSource = CompetitionDto["resultSource"];

/** Where a competition's results come from, and whether typed-in ones name their players. */
export interface CompetitionResultSourceValue {
  readonly resultSource: CompetitionResultSource;
  readonly manualPlayerStatsEnabled: boolean;
}

export const DEFAULT_RESULT_SOURCE: CompetitionResultSourceValue = {
  resultSource: "ea-clubs",
  manualPlayerStatsEnabled: false,
};

/** Player stats only exist for typed-in results; the API refuses them for EA competitions. */
export function withResultSource(
  value: CompetitionResultSourceValue,
  resultSource: CompetitionResultSource,
): CompetitionResultSourceValue {
  return {
    resultSource,
    manualPlayerStatsEnabled: resultSource === "manual" && value.manualPlayerStatsEnabled,
  };
}

export function resultSourceLabel(value: CompetitionResultSourceValue, t: Translator): string {
  if (value.resultSource === "ea-clubs") return t("competitions.resultSource.eaClubs");
  return t(
    value.manualPlayerStatsEnabled
      ? "competitions.resultSource.summary.manualWithStats"
      : "competitions.resultSource.summary.manual",
  );
}

const ACTIVE: ReadonlySet<CompetitionStatusDto> = new Set(["registration", "published", "paused"]);

/**
 * Whether every competition the player is in right now types its results in by hand, so an EA
 * account or club has nothing to add. Without active competitions EA still feeds the personal
 * space, and one EA competition is enough to need it.
 */
export function playsOnlyManualCompetitions(
  competitions: readonly {
    readonly competition: Pick<CompetitionDto, "status" | "resultSource">;
  }[],
): boolean {
  const active = competitions.filter(({ competition }) => ACTIVE.has(competition.status));
  return (
    active.length > 0 && active.every(({ competition }) => competition.resultSource === "manual")
  );
}

/** Whether a competition can hold official typed-in figures for its players, ended or not. */
export function recordsManualPlayerStats(
  competition: Pick<CompetitionDto, "status" | "resultSource" | "manualPlayerStatsEnabled">,
): boolean {
  return (
    competition.resultSource === "manual" &&
    competition.manualPlayerStatsEnabled &&
    competition.status !== "draft"
  );
}
