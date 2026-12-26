import { QueryClient } from "@tanstack/react-query";
import { FutrobApiError } from "@futrob/sdk";

/**
 * Freshness of data that changes rarely, and mostly through this app's own mutations, which
 * invalidate it: profile, organization metadata, catalogs, rules, team names. Returning to the app
 * or to a retained screen only refreshes stale reads, so these do not travel each time.
 * Permissions, membership lists and live views (Match Center, disputes, activity, standings) keep
 * the default or their own shorter window.
 */
export const SEMI_STATIC_STALE_TIME_MS = 3 * 60_000;

export const DEFAULT_QUERY_STALE_TIME_MS = 30_000;

export function createMobileQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: DEFAULT_QUERY_STALE_TIME_MS,
        retry: (failureCount, error) => {
          if (error instanceof FutrobApiError && error.status >= 400 && error.status < 500) {
            return false;
          }
          return failureCount < 2;
        },
      },
      mutations: {
        retry: false,
      },
    },
  });
}

export function createTestMobileQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
}
