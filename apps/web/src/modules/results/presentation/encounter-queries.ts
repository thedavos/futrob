import { useQuery } from "@tanstack/react-query";
import { shouldRetryQuery } from "@/shared/presentation/query/create-query-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { encounterBrowserClient, EncounterClientError } from "./encounter-browser-client.ts";

export function useEncounterViewQuery(organizationId: string, encounterId: string) {
  return useQuery({
    queryKey: queryKeys.encounters.view(organizationId, encounterId),
    queryFn: () => encounterBrowserClient.getEncounterView(organizationId, encounterId),
    retry: shouldRetryQuery,
  });
}

export function useCompetitionEncountersQuery(organizationId: string, competitionId: string) {
  return useQuery({
    queryKey: queryKeys.encounters.competition(organizationId, competitionId),
    queryFn: () => encounterBrowserClient.listCompetitionEncounters(organizationId, competitionId),
    retry: shouldRetryQuery,
  });
}

export function useCompetitionDisputesQuery(organizationId: string, competitionId: string) {
  return useQuery({
    queryKey: queryKeys.encounters.disputes(organizationId, competitionId),
    queryFn: () => encounterBrowserClient.listCompetitionDisputes(organizationId, competitionId),
    retry: shouldRetryQuery,
  });
}

export function useEncounterCandidatesQuery(encounterId: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.encounters.candidates(encounterId),
    queryFn: () => encounterBrowserClient.listEncounterCandidates(encounterId),
    enabled,
    retry: shouldRetryQuery,
  });
}

export function isRefusal(error: Error | null): "not_found" | "forbidden" | null {
  if (!(error instanceof EncounterClientError)) return null;
  if (error.status === 404) return "not_found";
  // A lapsed session refuses as definitively as a 403: cached data must not stay visible.
  if (error.status === 401 || error.status === 403) return "forbidden";
  return null;
}
