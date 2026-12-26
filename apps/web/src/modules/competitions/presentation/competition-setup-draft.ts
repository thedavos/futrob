import {
  updateCompetitionDraftRequestSchema,
  type CompetitionDraftDto,
  type UpdateCompetitionDraftRequest,
} from "@futrob/api-contracts";
import {
  profileFieldsFromCompetition,
  toTeamsAndSchedule,
} from "./competition-profile-fields-value.ts";

export function toUpdateInput(draft: CompetitionDraftDto): UpdateCompetitionDraftRequest {
  return {
    name: draft.competition.name,
    gameEdition: draft.competition.gameEdition,
    platform: draft.competition.platform,
    region: draft.competition.region,
    timeZone: draft.competition.timeZone,
    format: draft.competition.format,
    resultSource: draft.competition.resultSource,
    manualPlayerStatsEnabled: draft.competition.manualPlayerStatsEnabled,
    rules: {
      regularStage: draft.rules.regularStage,
      knockoutStage: draft.rules.knockoutStage,
      maxRosterSize: draft.rules.maxRosterSize,
      rankingEligibility: draft.rules.rankingEligibility,
    },
  };
}

/** The request a save of the untouched draft would send. */
export function savedDraftInput(draft: CompetitionDraftDto): UpdateCompetitionDraftRequest {
  return {
    ...toUpdateInput(draft),
    ...toTeamsAndSchedule(profileFieldsFromCompetition(draft.competition)),
  };
}

/**
 * Compares drafts by what a save would send. The server's rules and the form list keys in
 * different orders; parsing writes them in schema order, so equal drafts give equal keys. A draft
 * the schema rejects cannot match the saved one, which the server accepted.
 */
export function draftKey(input: UpdateCompetitionDraftRequest): string {
  const parsed = updateCompetitionDraftRequestSchema.safeParse(input);
  return parsed.success ? JSON.stringify(parsed.data) : `invalid:${JSON.stringify(input)}`;
}
