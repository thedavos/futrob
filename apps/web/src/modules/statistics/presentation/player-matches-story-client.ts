import type {
  GetMyGameProfileResponse,
  GetMyMatchesResponse,
  GetMyRecentMatchesResponse,
  GetMyStatisticsResponse,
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

const hang = <T>(): Promise<T> => new Promise(() => undefined);

let state: PlayerMatchesStoryState & PlayerStatisticsStoryState = {
  recent: { status: "needs_club" },
  profile: { status: "needs_club" },
};

export function configurePlayerMatchesStory(next: PlayerMatchesStoryState): void {
  state = { ...state, ...next };
}

export function configurePlayerStatisticsStory(next: PlayerStatisticsStoryState): void {
  state = { ...state, ...next };
}

export const statisticsBrowserClient = {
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
