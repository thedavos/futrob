import type { GetMyRecentMatchInput } from "@futrob/sdk";
import type {
  GetCompetitionTeamStatisticsResponse,
  GetMyGameProfileQueryInput,
  GetMyGameProfileResponse,
  GetMyMatchesQuery,
  GetMyMatchesResponse,
  GetMyRecentMatchesQueryInput,
  GetMyRecentMatchesResponse,
  GetMyRecentMatchResponse,
  GetMyStatisticsQuery,
  GetMyStatisticsResponse,
} from "@futrob/api-contracts";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";

export type GetMyRecentMatchBrowserInput = GetMyRecentMatchInput;

/**
 * Statistics reads through the shared browser SDK (web BFF); errors arrive as
 * `FutrobApiError`. Storybook swaps this module for `player-matches-story-client.ts`.
 */
export const statisticsBrowserClient = {
  getCompetitionTeamStatistics(
    organizationId: string,
    competitionId: string,
  ): Promise<GetCompetitionTeamStatisticsResponse> {
    return browserSdkClient().statistics.getCompetitionTeamStatistics({
      organizationId,
      competitionId,
    });
  },
  getMyStatistics(filters: GetMyStatisticsQuery = {}): Promise<GetMyStatisticsResponse> {
    return browserSdkClient().statistics.getMyStatistics(filters);
  },
  getMyMatches(filters: Partial<GetMyMatchesQuery> = {}): Promise<GetMyMatchesResponse> {
    return browserSdkClient().statistics.getMyMatches(filters);
  },
  getMyRecentMatches(
    filters: GetMyRecentMatchesQueryInput = {},
  ): Promise<GetMyRecentMatchesResponse> {
    return browserSdkClient().statistics.getMyRecentMatches(filters);
  },
  getMyGameProfile(filters: GetMyGameProfileQueryInput = {}): Promise<GetMyGameProfileResponse> {
    return browserSdkClient().statistics.getMyGameProfile(filters);
  },
  getMyRecentMatch(input: GetMyRecentMatchBrowserInput): Promise<GetMyRecentMatchResponse> {
    return browserSdkClient().statistics.getMyRecentMatch(input);
  },
};
