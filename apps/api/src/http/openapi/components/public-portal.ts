import {
  getPublicBracketResponseSchema,
  getPublicCalendarResponseSchema,
  getPublicFixtureResponseSchema,
  getPublicResultResponseSchema,
  getPublicCompetitionResponseSchema,
  getPublicCoverResponseSchema,
  getPublicOrganizationResponseSchema,
  getPublicRankingResponseSchema,
  getPublicRulesResponseSchema,
  getPublicStandingsResponseSchema,
  getPublicTeamResponseSchema,
  getPublicTeamsResponseSchema,
  listPublicCompetitionsResponseSchema,
  publicBracketEncounterSchema,
  publicBracketSideSchema,
  publicBracketStageSchema,
  publicCalendarEntrySchema,
  publicMatchScoreSchema,
  publicStageRulesSchema,
  publicCompetitionProgressSchema,
  publicCompetitionSchema,
  publicStandingRowSchema,
  publicStandingTableSchema,
  publicOrganizationCompetitionSchema,
  publicTeamProfileSchema,
  publicTeamStandingSchema,
  resolvePublicMediaResponseSchema,
} from "@futrob/api-contracts";
import { namedSchema } from "@/http/openapi/named-schema.ts";

export const PublicCompetitionProgress = namedSchema(
  "PublicCompetitionProgress",
  publicCompetitionProgressSchema,
);
export const PublicCompetition = namedSchema("PublicCompetition", publicCompetitionSchema);
export const GetPublicCompetitionResponse = namedSchema(
  "GetPublicCompetitionResponse",
  getPublicCompetitionResponseSchema,
);
export const GetPublicCoverResponse = namedSchema(
  "GetPublicCoverResponse",
  getPublicCoverResponseSchema,
);
export const PublicStandingRow = namedSchema("PublicStandingRow", publicStandingRowSchema);
export const PublicStandingTable = namedSchema("PublicStandingTable", publicStandingTableSchema);
export const GetPublicStandingsResponse = namedSchema(
  "GetPublicStandingsResponse",
  getPublicStandingsResponseSchema,
);
export const PublicCalendarEntry = namedSchema("PublicCalendarEntry", publicCalendarEntrySchema);
export const GetPublicFixtureResponse = namedSchema(
  "GetPublicFixtureResponse",
  getPublicFixtureResponseSchema,
);
export const GetPublicResultResponse = namedSchema(
  "GetPublicResultResponse",
  getPublicResultResponseSchema,
);

export const GetPublicCalendarResponse = namedSchema(
  "GetPublicCalendarResponse",
  getPublicCalendarResponseSchema,
);
export const PublicMatchScore = namedSchema("PublicMatchScore", publicMatchScoreSchema);
export const GetPublicTeamsResponse = namedSchema(
  "GetPublicTeamsResponse",
  getPublicTeamsResponseSchema,
);
export const PublicStageRules = namedSchema("PublicStageRules", publicStageRulesSchema);
export const GetPublicRulesResponse = namedSchema(
  "GetPublicRulesResponse",
  getPublicRulesResponseSchema,
);
export const PublicBracketSide = namedSchema("PublicBracketSide", publicBracketSideSchema);
export const PublicBracketEncounter = namedSchema(
  "PublicBracketEncounter",
  publicBracketEncounterSchema,
);
export const PublicBracketStage = namedSchema("PublicBracketStage", publicBracketStageSchema);
export const GetPublicBracketResponse = namedSchema(
  "GetPublicBracketResponse",
  getPublicBracketResponseSchema,
);
export const GetPublicRankingResponse = namedSchema(
  "GetPublicRankingResponse",
  getPublicRankingResponseSchema,
);
export const ListPublicCompetitionsResponse = namedSchema(
  "ListPublicCompetitionsResponse",
  listPublicCompetitionsResponseSchema,
);
export const PublicTeamStanding = namedSchema("PublicTeamStanding", publicTeamStandingSchema);
export const PublicTeamProfile = namedSchema("PublicTeamProfile", publicTeamProfileSchema);
export const GetPublicTeamResponse = namedSchema(
  "GetPublicTeamResponse",
  getPublicTeamResponseSchema,
);
export const PublicOrganizationCompetition = namedSchema(
  "PublicOrganizationCompetition",
  publicOrganizationCompetitionSchema,
);
export const GetPublicOrganizationResponse = namedSchema(
  "GetPublicOrganizationResponse",
  getPublicOrganizationResponseSchema,
);
export const ResolvePublicMediaResponse = namedSchema(
  "ResolvePublicMediaResponse",
  resolvePublicMediaResponseSchema,
);
