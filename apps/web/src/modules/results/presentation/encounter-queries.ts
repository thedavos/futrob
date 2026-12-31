import { useContext } from "react";
import { SessionActorContext } from "@/shared/presentation/query/session-actor.ts";
import { useQuery } from "@tanstack/react-query";
import { FutrobApiError } from "@futrob/sdk";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { shouldRetryQuery } from "@/shared/presentation/query/create-query-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import {
  readKeepingRefusal,
  storedReadStaleTime,
} from "@/shared/presentation/query/stored-refusal.ts";

export function useCompetitionEncountersQuery(organizationId: string, competitionId: string) {
  const actorId = useContext(SessionActorContext);
  return useQuery({
    queryKey: queryKeys.encounters.competitionForActor(organizationId, competitionId, actorId),
    queryFn: ({ signal }) =>
      browserSdkClient().encounters.listByCompetition(organizationId, competitionId, { signal }),
    retry: shouldRetryQuery,
  });
}

export function useCompetitionDisputesQuery(organizationId: string, competitionId: string) {
  return useQuery({
    queryKey: queryKeys.encounters.disputes(organizationId, competitionId),
    queryFn: ({ signal }) =>
      readKeepingRefusal(
        () =>
          browserSdkClient().results.listCompetitionDisputes(organizationId, competitionId, {
            signal,
          }),
        (error) => (error instanceof FutrobApiError ? error.status : undefined),
      ),
    staleTime: storedReadStaleTime,
    retry: shouldRetryQuery,
  });
}

export function isRefusal(error: Error | null): "not_found" | "forbidden" | null {
  if (!(error instanceof FutrobApiError)) return null;
  if (error.status === 404) return "not_found";
  // A lapsed session refuses as definitively as a 403: cached data must not stay visible.
  if (error.status === 401 || error.status === 403) return "forbidden";
  return null;
}
