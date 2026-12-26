import type {
  GetMyGameProfileResponse,
  GetMyMatchesResponse,
  GetMyPlayerCardResponse,
  GetMyPlayerInsightsResponse,
  GetMyRecentMatchesResponse,
  GetMyStatisticsResponse,
  GetMyTeammateComparisonResponse,
} from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";

/** Storybook-only client. Production code keeps `statistics-browser-client.ts`. */
const unavailable = () =>
  new FutrobApiError({
    status: 503,
    body: { code: "game_data.unavailable", messageKey: "errors.game_data.unavailable" },
  });

export type PlayerMatchesStoryState = {
  readonly recent: "pending" | "error" | GetMyRecentMatchesResponse;
};

export type PlayerStatisticsStoryState = {
  readonly profile: "pending" | "error" | GetMyGameProfileResponse;
};

type InsightsAnswer<T> = "pending" | "error" | FutrobApiError | T;
export type PlayerInsightsStoryState = {
  readonly insights: InsightsAnswer<GetMyPlayerInsightsResponse>;
  readonly teammate: InsightsAnswer<GetMyTeammateComparisonResponse>;
  readonly card: InsightsAnswer<GetMyPlayerCardResponse>;
};

const hang = <T>(): Promise<T> => new Promise(() => undefined);

let state: PlayerMatchesStoryState & PlayerStatisticsStoryState & PlayerInsightsStoryState = {
  recent: { status: "needs_club" },
  profile: { status: "needs_club" },
  insights: { status: "needs_club" },
  teammate: { status: "needs_club" },
  card: { status: "needs_club" },
};

function answer<T>(value: InsightsAnswer<T>): Promise<T> {
  if (value === "pending") return hang();
  if (value === "error") return Promise.reject(unavailable());
  return value instanceof FutrobApiError ? Promise.reject(value) : Promise.resolve(value);
}

export function configurePlayerMatchesStory(next: PlayerMatchesStoryState): void {
  state = { ...state, ...next };
}

export function configurePlayerStatisticsStory(next: PlayerStatisticsStoryState): void {
  state = { ...state, ...next };
}

export function configurePlayerInsightsStory(next: PlayerInsightsStoryState): void {
  state = { ...state, ...next };
}

export const statisticsBrowserClient = {
  getMyPlayerInsights: () => answer(state.insights),
  getMyTeammateComparison: () => answer(state.teammate),
  getMyPlayerCard: () => answer(state.card),

  getMyStatistics(): Promise<GetMyStatisticsResponse> {
    return Promise.resolve({ statistics: null });
  },

  getMyMatches(): Promise<GetMyMatchesResponse> {
    return Promise.resolve({ matches: [], nextCursor: null });
  },

  getMyRecentMatches(_query?: {
    readonly externalClubId?: string;
  }): Promise<GetMyRecentMatchesResponse> {
    const recent = state.recent;
    if (recent === "pending") return hang();
    if (recent === "error") {
      return Promise.reject(unavailable());
    }
    return Promise.resolve(recent);
  },

  getMyGameProfile(_query?: {
    readonly externalClubId?: string;
    readonly from?: string;
    readonly to?: string;
  }): Promise<GetMyGameProfileResponse> {
    const profile = state.profile;
    if (profile === "pending") return hang();
    if (profile === "error") {
      return Promise.reject(unavailable());
    }
    return Promise.resolve(profile);
  },
};
