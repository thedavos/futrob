import { useQuery } from "@tanstack/react-query";
import { FutrobApiError } from "@futrob/sdk";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { shouldRetryQuery } from "@/shared/presentation/query/create-query-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";

export function useEncounterViewQuery(organizationId: string, encounterId: string) {
  return useQuery({
    queryKey: queryKeys.encounters.view(organizationId, encounterId),
    queryFn: ({ signal }) =>
      browserSdkClient().encounters.getView(organizationId, encounterId, { signal }),
    retry: shouldRetryQuery,
  });
}

export function useMatchCenterQuery(organizationId: string, encounterId: string) {
  return useQuery({
    queryKey: queryKeys.encounters.matchCenter(organizationId, encounterId),
    queryFn: ({ signal }) =>
      browserSdkClient().encounters.getMatchCenter(organizationId, encounterId, { signal }),
    retry: shouldRetryQuery,
  });
}

export function useCompetitionEncountersQuery(organizationId: string, competitionId: string) {
  return useQuery({
    queryKey: queryKeys.encounters.competition(organizationId, competitionId),
    queryFn: ({ signal }) =>
      browserSdkClient().encounters.listByCompetition(organizationId, competitionId, { signal }),
    retry: shouldRetryQuery,
  });
}

export function useCompetitionDisputesQuery(organizationId: string, competitionId: string) {
  return useQuery({
    queryKey: queryKeys.encounters.disputes(organizationId, competitionId),
    queryFn: ({ signal }) =>
      browserSdkClient().results.listCompetitionDisputes(organizationId, competitionId, { signal }),
    retry: shouldRetryQuery,
  });
}

export function useEncounterCandidatesQuery(encounterId: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.encounters.candidates(encounterId),
    queryFn: ({ signal }) =>
      browserSdkClient().results.listEncounterCandidates(encounterId, { signal }),
    enabled,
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
