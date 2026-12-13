import { useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import type {
  MatchCenterSelectionSectionDto,
  OfficialSelectionCommandResponse,
  OfficialSelectionViewDto,
} from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { shouldRetryQuery } from "@/shared/presentation/query/create-query-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import type { Attempt, CommandOutcome, Failure, SelectionRead } from "./selection-draft.ts";

const REFUSED = [401, 403, 404];

/**
 * 409 answers that are not about the version or status the user read: a reload cannot
 * fix them, so they are explained instead of reconciled.
 */
const NOT_A_CONFLICT = new Set([
  "results.integrity_flags_not_acknowledged",
  "results.reference_already_claimed",
  "results.candidate_not_associated",
  "results.provider_match_snapshot_missing",
  "results.administrative_origin_mismatch",
]);

const isRefusal = (error: Error | null) =>
  error instanceof FutrobApiError && REFUSED.includes(error.status);

/** Network failures and 5xx leave the outcome unknown: the server may have applied it. */
function failureOf(error: Error): Failure {
  if (!(error instanceof FutrobApiError)) return "unknown";
  if (error.code === "results.proposal_not_found") return "invalid";
  if (error.status === 409) return NOT_A_CONFLICT.has(error.code) ? "invalid" : "conflict";
  if (REFUSED.includes(error.status)) return "refused";
  if (error.status === 400 || error.status === 422) return "invalid";
  return "unknown";
}

/**
 * One persisted selection read plus the command path every panel shares: a conflict
 * reloads the read, and an accepted command refreshes every Encounter view.
 */
export function useSelectionRead<Intent>({
  enabled,
  preloaded,
  preloadedRefreshing = false,
  preloadedRefreshFailed = false,
  onPreloadedRefresh,
  queryKey,
  read,
  send,
}: {
  readonly enabled: boolean;
  readonly preloaded?: MatchCenterSelectionSectionDto;
  readonly preloadedRefreshing?: boolean;
  readonly preloadedRefreshFailed?: boolean;
  readonly onPreloadedRefresh?: () => Promise<void>;
  readonly queryKey: QueryKey;
  readonly read: (signal: AbortSignal) => Promise<OfficialSelectionViewDto>;
  readonly send: (attempt: Attempt<Intent>) => Promise<OfficialSelectionCommandResponse>;
}): SelectionRead<Intent> {
  const queryClient = useQueryClient();
  const refreshAfterSelection = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.encounters.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.activities.all }),
    ]);
  const useStandalone = preloaded === undefined;
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => read(signal),
    enabled: enabled && useStandalone,
    retry: shouldRetryQuery,
  });

  const reload = async () => {
    if (onPreloadedRefresh) {
      await onPreloadedRefresh();
    } else {
      await query.refetch();
    }
  };
  const refresh = () => {
    void reload();
  };

  if (!useStandalone) {
    if (preloaded.status === "forbidden" || preloaded.status === "not_applicable") {
      return { kind: "forbidden" };
    }
    return {
      kind: "ready",
      view: preloaded.data,
      refreshing: preloadedRefreshing,
      refreshFailed: preloadedRefreshFailed,
      refresh,
      submit: async (attempt): Promise<CommandOutcome> => {
        try {
          await send(attempt);
        } catch (error) {
          const failure = error instanceof Error ? failureOf(error) : "unknown";
          if (failure === "conflict") await reload();
          return {
            ok: false,
            failure,
            code: error instanceof FutrobApiError ? error.code : null,
          };
        }
        await refreshAfterSelection();
        return { ok: true };
      },
    };
  }

  if (query.isError && isRefusal(query.error)) return { kind: "forbidden" };
  if (query.data) {
    return {
      kind: "ready",
      view: query.data,
      refreshing: query.isFetching,
      refreshFailed: query.isRefetchError,
      refresh,
      submit: async (attempt): Promise<CommandOutcome> => {
        try {
          await send(attempt);
        } catch (error) {
          const failure = error instanceof Error ? failureOf(error) : "unknown";
          if (failure === "conflict") await query.refetch();
          return {
            ok: false,
            failure,
            code: error instanceof FutrobApiError ? error.code : null,
          };
        }
        await refreshAfterSelection();
        return { ok: true };
      },
    };
  }
  if (query.isError) return { kind: "error", retry: refresh };
  return { kind: "loading" };
}
