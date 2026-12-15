import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ImposeSanctionRequest } from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { shouldRetryQuery } from "@/shared/presentation/query/create-query-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";

export function sanctionRefusal(error: Error | null): "forbidden" | "not_found" | null {
  if (!(error instanceof FutrobApiError)) return null;
  if (error.status === 403) return "forbidden";
  if (error.status === 404) return "not_found";
  return null;
}

/** Copy for a failed impose or revoke: the domain code when the API sent one. */
export function sanctionFailureText(error: Error | null, t: Translator): string {
  return error instanceof FutrobApiError ? t.error(error.code) : t("errors.fallback");
}

export function useCompetitionSanctionsQuery(organizationId: string, competitionId: string) {
  return useQuery({
    queryKey: queryKeys.competitions.sanctions(organizationId, competitionId),
    // A sanction can be revoked in another tab while the operator is in Match Center.
    refetchOnMount: "always",
    queryFn: ({ signal }) =>
      browserSdkClient().sanctions.list(organizationId, competitionId, { signal }),
    retry: shouldRetryQuery,
  });
}

export function useTeamSanctionsQuery(
  organizationId: string,
  competitionId: string,
  teamId: string,
) {
  return useQuery({
    queryKey: queryKeys.competitions.teamSanctions(organizationId, competitionId, teamId),
    queryFn: ({ signal }) =>
      browserSdkClient().sanctions.listForTeam(organizationId, competitionId, teamId, { signal }),
    retry: shouldRetryQuery,
  });
}

/**
 * Impose and revoke. Both refresh every sanctions list of the competition and its
 * statistics, because a points deduction rebuilds the table (ADR-0028), and its fixture and
 * encounters, because the new table can move who qualifies from it (#359).
 */
export function useSanctionCommands(organizationId: string, competitionId: string) {
  const queryClient = useQueryClient();
  async function refresh() {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: queryKeys.competitions.sanctions(organizationId, competitionId),
      }),
      queryClient.invalidateQueries({ queryKey: queryKeys.statistics.all }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.scheduling.currentFixture(organizationId, competitionId),
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.encounters.competition(organizationId, competitionId),
      }),
      queryClient.invalidateQueries({ queryKey: queryKeys.activities.all }),
    ]);
  }
  const impose = useMutation({
    mutationFn: (input: ImposeSanctionRequest) =>
      browserSdkClient().sanctions.impose(organizationId, competitionId, input),
    onSuccess: refresh,
  });
  const revoke = useMutation({
    mutationFn: (input: { readonly sanctionId: string; readonly reason: string }) =>
      browserSdkClient().sanctions.revoke(organizationId, competitionId, input.sanctionId, {
        reason: input.reason,
      }),
    onSuccess: refresh,
  });
  return { impose, revoke };
}
