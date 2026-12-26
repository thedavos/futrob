import type { CompetitionDraftDto, UpdateCompetitionDraftRequest } from "@futrob/api-contracts";

/**
 * Applies only the draft metadata fields that changed relative to `snapshot` so overlapping
 * optimistic edits (e.g. name + exploreListing, or name + region) compose cleanly and roll
 * back independently.
 */
export function applyDraftMetadataPatch(
  current: CompetitionDraftDto,
  snapshot: CompetitionDraftDto | undefined,
  input: UpdateCompetitionDraftRequest | undefined,
): CompetitionDraftDto {
  if (!input) return current;
  const baseCompetition = snapshot?.competition ?? current.competition;
  const nextCompetition = { ...current.competition };

  if (input.name !== undefined && input.name !== baseCompetition.name) {
    nextCompetition.name = input.name;
  }
  if (input.gameEdition !== undefined && input.gameEdition !== baseCompetition.gameEdition) {
    nextCompetition.gameEdition = input.gameEdition;
  }
  if (input.platform !== undefined && input.platform !== baseCompetition.platform) {
    nextCompetition.platform = input.platform;
  }
  if (input.region !== undefined && input.region !== baseCompetition.region) {
    nextCompetition.region = input.region;
  }
  if (input.timeZone !== undefined && input.timeZone !== baseCompetition.timeZone) {
    nextCompetition.timeZone = input.timeZone;
  }
  if (input.format !== undefined && input.format !== baseCompetition.format) {
    nextCompetition.format = input.format;
  }
  if (input.resultSource !== undefined && input.resultSource !== baseCompetition.resultSource) {
    nextCompetition.resultSource = input.resultSource;
  }
  if (
    input.manualPlayerStatsEnabled !== undefined &&
    input.manualPlayerStatsEnabled !== baseCompetition.manualPlayerStatsEnabled
  ) {
    nextCompetition.manualPlayerStatsEnabled = input.manualPlayerStatsEnabled;
  }
  if (
    input.teams !== undefined &&
    (input.teams.min !== baseCompetition.teams.min || input.teams.max !== baseCompetition.teams.max)
  ) {
    nextCompetition.teams = input.teams;
  }
  if (
    input.schedule !== undefined &&
    (input.schedule.startsOn !== baseCompetition.schedule.startsOn ||
      input.schedule.endsOn !== baseCompetition.schedule.endsOn)
  ) {
    nextCompetition.schedule = input.schedule;
  }
  if (
    input.cover !== undefined &&
    JSON.stringify(input.cover) !== JSON.stringify(baseCompetition.cover)
  ) {
    nextCompetition.cover = input.cover;
  }

  let nextRules = current.rules;
  if (input.rules !== undefined) {
    const baseRules = snapshot?.rules ?? current.rules;
    const patchedRules = { ...current.rules };
    let rulesChanged = false;
    if (JSON.stringify(input.rules.regularStage) !== JSON.stringify(baseRules.regularStage)) {
      patchedRules.regularStage = input.rules.regularStage;
      rulesChanged = true;
    }
    if (JSON.stringify(input.rules.knockoutStage) !== JSON.stringify(baseRules.knockoutStage)) {
      patchedRules.knockoutStage = input.rules.knockoutStage;
      rulesChanged = true;
    }
    if (input.rules.maxRosterSize !== baseRules.maxRosterSize) {
      patchedRules.maxRosterSize = input.rules.maxRosterSize;
      rulesChanged = true;
    }
    if (
      input.rules.rankingEligibility !== undefined &&
      JSON.stringify(input.rules.rankingEligibility) !==
        JSON.stringify(baseRules.rankingEligibility)
    ) {
      patchedRules.rankingEligibility = input.rules.rankingEligibility;
      rulesChanged = true;
    }
    if (rulesChanged) nextRules = patchedRules;
  }

  return {
    ...current,
    competition: nextCompetition,
    rules: nextRules,
  };
}
