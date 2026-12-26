import {
  getMyPlayerInsightsQuerySchema,
  getMyTeammateComparisonParamsSchema,
} from "@futrob/api-contracts";
import {
  GetMyPlayerCardResponse,
  GetMyPlayerInsightsResponse,
  GetMyTeammateComparisonResponse,
} from "@/http/openapi/components.ts";
import { defineRoute } from "@/http/openapi/define-route.ts";

const PLAYER_PLUS_ERRORS = {
  402: "Player Plus is not active for the actor",
  403: "The club is not associated with the actor's player profile",
} as const;

export const getMyPlayerInsightsRoute = defineRoute({
  method: "get",
  path: "/players/me/insights",
  operationId: "getMyPlayerInsights",
  tags: ["players"],
  summary: "Read the Player Plus analysis of the recent provider window for one club",
  query: getMyPlayerInsightsQuerySchema,
  success: {
    status: 200,
    description:
      "Report, findings, teammate chemistry, streaks and consistency, or a missing-club/account state",
    schema: GetMyPlayerInsightsResponse,
  },
  errors: [400, 401, 402, 403, 429, 502, 503],
  errorDescriptions: PLAYER_PLUS_ERRORS,
});

export const getMyTeammateComparisonRoute = defineRoute({
  method: "get",
  path: "/players/me/insights/teammates/{teammateId}",
  operationId: "getMyTeammateComparison",
  tags: ["players"],
  summary: "Compare the authenticated player with a teammate over the matches they shared",
  params: getMyTeammateComparisonParamsSchema,
  query: getMyPlayerInsightsQuerySchema,
  success: {
    status: 200,
    description:
      "Shared-match comparison, teammate_not_found without shared matches, or a missing-club/account state",
    schema: GetMyTeammateComparisonResponse,
  },
  errors: [400, 401, 402, 403, 429, 502, 503],
  errorDescriptions: PLAYER_PLUS_ERRORS,
});

export const getMyPlayerCardRoute = defineRoute({
  method: "get",
  path: "/players/me/insights/card",
  operationId: "getMyPlayerCard",
  tags: ["players"],
  summary: "Read the data of the shareable player card, without private fields",
  query: getMyPlayerInsightsQuerySchema,
  success: {
    status: 200,
    description: "Card data with the Futrob rating formula, or a missing-club/account state",
    schema: GetMyPlayerCardResponse,
  },
  errors: [400, 401, 402, 403, 429, 502, 503],
  errorDescriptions: PLAYER_PLUS_ERRORS,
});
