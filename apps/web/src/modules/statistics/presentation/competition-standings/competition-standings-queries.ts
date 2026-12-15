import { useQuery } from "@tanstack/react-query";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { STATISTICS_PERMISSION } from "@futrob/statistics";
import { FutrobApiError } from "@futrob/sdk";
import { CompetitionsClientError } from "@/modules/competitions/presentation/competitions-browser-client.ts";
import { competitionManagementAllQueryOptions } from "@/modules/teams/presentation/competition-team-queries.ts";
import { useEffectivePermissions } from "@/shared/presentation/query/use-effective-permissions.ts";
import { shouldRetryQuery } from "@/shared/presentation/query/create-query-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import {
  readKeepingRefusal,
  type AuthoritativeStatus,
} from "@/shared/presentation/query/stored-refusal.ts";
import {
  CompetitionStandingsClientError,
  getCompetitionStandings,
} from "./competition-standings-client.ts";

function clientStatus(error: Error): number | undefined {
  return error instanceof CompetitionStandingsClientError ||
    error instanceof CompetitionsClientError ||
    error instanceof FutrobApiError
    ? error.status
    : undefined;
}

function standingsRefusal(status: AuthoritativeStatus): Refusal["refused"] {
  switch (status) {
    case 401:
      return "session";
    case 403:
      return "permission";
    case 404:
      return "not_found";
    default: {
      const unexpected: never = status;
      return unexpected;
    }
  }
}

/**
 * A refusal (401, 403, or a 404 for a missing competition) is stored as the query's value, not
 * thrown. Query data survives later errors, so a thrown refusal would let an older success reappear after the next transient failure; as a value
 * it replaces that success and stays until a fresh read for the same key succeeds.
 */
export type Refusal = { readonly refused: "permission" | "session" | "not_found" };

export function isRefusal<T extends object>(value: T | Refusal | undefined): value is Refusal {
  return value !== undefined && "refused" in value;
}

async function refusedAsValue<T>(read: () => Promise<T>): Promise<T | Refusal> {
  const readResult = await readKeepingRefusal(read, clientStatus);
  if (readResult.outcome === "refused") return { refused: standingsRefusal(readResult.status) };
  return readResult.value;
}

const standingsKey = (organizationId: string, competitionId: string) =>
  [...queryKeys.statistics.all, "competition", organizationId, competitionId, "standings"] as const;

const STANDINGS_REFRESH_MS = 15_000;

/**
 * Whether a Swiss competition has settled every round. Unknown reads as false: the server still
 * refuses a command on a round that is over, so a failed read only costs an explained refusal.
 */
export function useSwissStandingsFinal(
  organizationId: string,
  competitionId: string,
  enabled: boolean,
): boolean {
  const { data } = useQuery({
    queryKey: standingsKey(organizationId, competitionId),
    queryFn: () => refusedAsValue(() => getCompetitionStandings(organizationId, competitionId)),
    enabled,
  });
  return !isRefusal(data) && data?.standings?.swiss?.isFinal === true;
}

/**
 * Standings are read only once EffectiveAccess allows `statistics.read` for the
 * competition; the server authorizes the read again.
 */
export function useCompetitionStandings(organizationId: string, competitionId: string) {
  const access = useEffectivePermissions({ organizationId, competitionId }, [
    STATISTICS_PERMISSION.read,
    COMPETITION_PERMISSION.read,
  ]);
  const allowed = access.allowed.has(STATISTICS_PERMISSION.read);
  const canViewEncounters = access.allowed.has(COMPETITION_PERMISSION.read);
  const standings = useQuery({
    queryKey: standingsKey(organizationId, competitionId),
    queryFn: () => refusedAsValue(() => getCompetitionStandings(organizationId, competitionId)),
    enabled: allowed,
    // Approvals on other devices cannot invalidate this tab. Recheck on return and keep
    // visible tables (including an empty first table) current until the server refuses access.
    staleTime: 0,
    refetchInterval: ({ state }) =>
      state.data && !isRefusal(state.data) ? STANDINGS_REFRESH_MS : false,
    retry: shouldRetryQuery,
  });
  return { access, allowed, canViewEncounters, standings };
}

/**
 * Names for the standings rows. Read from the competition's team list, which staff may read inside
 * their competition; the organization team list needs `teams.read` at organization scope.
 * The table stays readable if they do not load.
 */
export function useStandingsTeamNames(
  organizationId: string,
  competitionId: string,
  enabled: boolean,
) {
  return useQuery({
    ...competitionManagementAllQueryOptions(organizationId, competitionId),
    enabled: enabled && organizationId.length > 0 && competitionId.length > 0,
    select: (
      read,
    ): { readonly teams: readonly { readonly id: string; readonly name: string }[] } | Refusal => {
      if (read.outcome === "refused") return { refused: standingsRefusal(read.status) };
      return {
        teams: read.value.map((item) => ({ id: item.team.id, name: item.team.name })),
      };
    },
  });
}
