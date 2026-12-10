import { defineRoute, PLAN_GATED_DESCRIPTION } from "@/http/openapi/define-route.ts";
import { pathParams } from "@/http/openapi/path-params.ts";
import {
  GetCompetitionRankingsResponse,
  GetCompetitionStandingsResponse,
  GetCompetitionTeamStatisticsResponse,
  GetTeamPerformanceRankingResponse,
} from "@/http/openapi/components.ts";
import {
  rebuildCompetitionStatisticsResponseSchema,
  getCompetitionRankingsQuerySchema,
} from "@futrob/api-contracts";

export const getTeamPerformanceRankingRoute = defineRoute({
  method: "get",
  path: "/organizations/{organizationId}/competitions/{competitionId}/team-performance-ranking",
  operationId: "getTeamPerformanceRanking",
  tags: ["statistics"],
  summary: "Read the versioned official team performance ranking, separate from standings",
  params: pathParams(["organizationId", "competitionId"]),
  success: {
    status: 200,
    description:
      "Ranking with component coverage, or null before the first rebuild. Incomplete rows have no score or position.",
    schema: GetTeamPerformanceRankingResponse,
  },
  errors: [401, 402, 403],
  errorDescriptions: { 402: PLAN_GATED_DESCRIPTION },
});

export const getCompetitionStandingsRoute = defineRoute({
  method: "get",
  path: "/organizations/{organizationId}/competitions/{competitionId}/standings",
  operationId: "getCompetitionStandings",
  tags: ["statistics"],
  summary: "Read the official competition standings snapshot",
  params: pathParams(["organizationId", "competitionId"]),
  success: {
    status: 200,
    description: "Standing snapshot or null when nothing has been projected",
    schema: GetCompetitionStandingsResponse,
  },
  errors: [401, 403],
});

export const getCompetitionTeamStatisticsRoute = defineRoute({
  method: "get",
  path: "/organizations/{organizationId}/competitions/{competitionId}/team-statistics",
  operationId: "getCompetitionTeamStatistics",
  tags: ["statistics"],
  summary: "Read official team competition statistics",
  params: pathParams(["organizationId", "competitionId"]),
  success: {
    status: 200,
    description: "Team competition aggregates",
    schema: GetCompetitionTeamStatisticsResponse,
  },
  errors: [401, 403],
});

export const getCompetitionRankingsRoute = defineRoute({
  method: "get",
  path: "/organizations/{organizationId}/competitions/{competitionId}/rankings",
  operationId: "getCompetitionRankings",
  tags: ["statistics"],
  summary: "Read competition player ranking snapshots",
  params: pathParams(["organizationId", "competitionId"]),
  query: getCompetitionRankingsQuerySchema,
  success: {
    status: 200,
    description: "Ranking snapshots for the competition",
    schema: GetCompetitionRankingsResponse,
  },
  errors: [400, 401, 403, 409],
  errorDescriptions: {
    409: "Ranking cursor is stale because the snapshot revision changed (`statistics.ranking_cursor_stale`)",
  },
});

export const rebuildCompetitionStatisticsRoute = defineRoute({
  method: "post",
  path: "/internal/organizations/{organizationId}/competitions/{competitionId}/statistics/rebuild",
  operationId: "rebuildCompetitionStatistics",
  tags: ["statistics"],
  summary: "Rebuild official statistics, standings and rankings (superuser only)",
  description:
    "Rebuilds the tables and, in the same transaction, moves the qualifiers the bracket draws " +
    "from them, so the bracket never lags its table (#359). 409 " +
    "`scheduling.advancement_not_reversible` when a qualifier that would move already has a " +
    "selection or official result; nothing changes.",
  params: pathParams(["organizationId", "competitionId"]),
  success: {
    status: 200,
    description: "Reconstruction completed",
    schema: rebuildCompetitionStatisticsResponseSchema,
  },
  errors: [400, 401, 403, 404, 409],
});
