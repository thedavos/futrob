/**
 * Where a competition's results come from (ADR-0035). `ea-clubs` competitions sync candidates from
 * EA; `manual` ones never do, so no EA sync job may be created on their behalf.
 */
export const COMPETITION_RESULT_SOURCES = ["ea-clubs", "manual"] as const;
export type CompetitionResultSource = (typeof COMPETITION_RESULT_SOURCES)[number];

export interface CompetitionResultSettings {
  readonly resultSource: CompetitionResultSource;
  /** Captures goals, assists and cards per player by hand. Only a `manual` competition can. */
  readonly manualPlayerStatsEnabled: boolean;
}

export const DEFAULT_RESULT_SETTINGS: CompetitionResultSettings = {
  resultSource: "ea-clubs",
  manualPlayerStatsEnabled: false,
};

/**
 * Omitted parts keep `current`, except that leaving `manual` also drops its player stats capture.
 * Returns null when the capture is asked for on a competition that is not `manual`.
 */
export function resolveResultSettings(
  current: CompetitionResultSettings,
  input: Partial<CompetitionResultSettings>,
): CompetitionResultSettings | null {
  const resultSource = input.resultSource ?? current.resultSource;
  const isManual = resultSource === "manual";
  if (input.manualPlayerStatsEnabled && !isManual) return null;
  return {
    resultSource,
    manualPlayerStatsEnabled:
      input.manualPlayerStatsEnabled ?? (isManual && current.manualPlayerStatsEnabled),
  };
}
