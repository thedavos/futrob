import type { GetMyRecentMatchInput, RequestOptions } from "@futrob/sdk";
import type {
  GetCompetitionTeamStatisticsResponse,
  GetMyGameProfileQueryInput,
  GetMyGameProfileResponse,
  GetMyMatchesQuery,
  GetMyMatchesResponse,
  GetMyPlayerCardResponse,
  GetMyPlayerInsightsQueryInput,
  GetMyPlayerInsightsResponse,
  GetMyRecentMatchesQueryInput,
  GetMyRecentMatchesResponse,
  GetMyRecentMatchResponse,
  GetMyStatisticsQuery,
  GetMyStatisticsResponse,
  GetMyTeammateComparisonParams,
  GetMyTeammateComparisonResponse,
} from "@futrob/api-contracts";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";

export type GetMyRecentMatchBrowserInput = GetMyRecentMatchInput;
export type GetMyTeammateComparisonBrowserInput = GetMyTeammateComparisonParams &
  GetMyPlayerInsightsQueryInput;

/**
 * Statistics reads through the shared browser SDK (web BFF); errors arrive as
 * `FutrobApiError`. Storybook swaps this module for `player-matches-story-client.ts`.
 */
export const statisticsBrowserClient = {
  getCompetitionTeamStatistics(
    organizationId: string,
    competitionId: string,
    options?: RequestOptions,
  ): Promise<GetCompetitionTeamStatisticsResponse> {
    return browserSdkClient().statistics.getCompetitionTeamStatistics(
      {
        organizationId,
        competitionId,
      },
      options,
    );
  },
  getMyStatistics(
    filters: GetMyStatisticsQuery = {},
    options?: RequestOptions,
  ): Promise<GetMyStatisticsResponse> {
    return browserSdkClient().statistics.getMyStatistics(filters, options);
  },
  getMyMatches(
    filters: Partial<GetMyMatchesQuery> = {},
    options?: RequestOptions,
  ): Promise<GetMyMatchesResponse> {
    return browserSdkClient().statistics.getMyMatches(filters, options);
  },
  getMyRecentMatches(
    filters: GetMyRecentMatchesQueryInput = {},
    options?: RequestOptions,
  ): Promise<GetMyRecentMatchesResponse> {
    return browserSdkClient().statistics.getMyRecentMatches(filters, options);
  },
  getMyGameProfile(
    filters: GetMyGameProfileQueryInput = {},
    options?: RequestOptions,
  ): Promise<GetMyGameProfileResponse> {
    return browserSdkClient().statistics.getMyGameProfile(filters, options);
  },
  getMyPlayerInsights(
    query: GetMyPlayerInsightsQueryInput,
    options?: RequestOptions,
  ): Promise<GetMyPlayerInsightsResponse> {
    return browserSdkClient().statistics.getMyPlayerInsights(query, options);
  },
  getMyTeammateComparison(
    input: GetMyTeammateComparisonBrowserInput,
    options?: RequestOptions,
  ): Promise<GetMyTeammateComparisonResponse> {
    return browserSdkClient().statistics.getMyTeammateComparison(input, options);
  },
  getMyPlayerCard(
    query: GetMyPlayerInsightsQueryInput,
    options?: RequestOptions,
  ): Promise<GetMyPlayerCardResponse> {
    return browserSdkClient().statistics.getMyPlayerCard(query, options);
  },
  getMyRecentMatch(
    input: GetMyRecentMatchBrowserInput,
    options?: RequestOptions,
  ): Promise<GetMyRecentMatchResponse> {
    return browserSdkClient().statistics.getMyRecentMatch(input, options);
  },
};
