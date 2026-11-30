import { QueryClient } from "@tanstack/react-query";
import {
  clientHttpErrorSchema,
  isClientHttpError,
} from "@/shared/infrastructure/http/client-http-error.ts";

export function shouldRetryQuery(failureCount: number, error: Error): boolean {
  const parsed = clientHttpErrorSchema.safeParse(error);
  if (parsed.success && isClientHttpError(parsed.data)) {
    return false;
  }
  return failureCount < 2;
}

/** How long a successful read stays fresh across screens before a remount refetches it. */
export const DEFAULT_QUERY_STALE_TIME_MS = 30_000;

export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: DEFAULT_QUERY_STALE_TIME_MS,
        retry: shouldRetryQuery,
      },
      mutations: {
        retry: false,
      },
    },
  });
}
