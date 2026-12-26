import { useQuery, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { z } from "zod";
import type {
  MatchCenterSelectionSectionDto,
  OfficialSelectionCommandResponse,
  OfficialSelectionViewDto,
} from "@futrob/api-contracts";
import { commandOutcomeOf, isSelectionRefusal, selectionSuccess } from "@futrob/sdk";
import { shouldRetryQuery } from "@/shared/presentation/query/create-query-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import type { Attempt, CommandOutcome, SelectionRead } from "./selection-draft.ts";

export interface EncounterMutationScope {
  readonly organizationId: string;
  readonly competitionId?: string;
  readonly encounterId: string;
}

function patchSelectionViewFromCommand(
  current: OfficialSelectionViewDto,
  response: OfficialSelectionCommandResponse,
): OfficialSelectionViewDto {
  const proposal = response.proposal;
  const proposals = proposal
    ? current.proposals.some((item) => item.id === proposal.id)
      ? current.proposals.map((item) => (item.id === proposal.id ? proposal : item))
      : [...current.proposals, proposal]
    : current.proposals;

  const existingActionIds = new Set(current.actions.map((item) => item.id));
  const actions = [
    ...current.actions,
    ...response.actions.filter((item) => !existingActionIds.has(item.id)),
  ];

  const dispute = response.dispute;
  const disputes = dispute
    ? current.disputes.some((item) => item.id === dispute.id)
      ? current.disputes.map((item) => (item.id === dispute.id ? dispute : item))
      : [...current.disputes, dispute]
    : current.disputes;

  const activeDispute = dispute
    ? dispute.status === "open" || dispute.status === "under_review"
      ? dispute
      : current.activeDispute?.id === dispute.id
        ? null
        : current.activeDispute
    : current.activeDispute;

  return {
    ...current,
    selection: response.selection,
    proposals,
    actions,
    disputes,
    activeDispute,
    approvedResultId: response.approvedResult?.id ?? current.approvedResultId,
    integrityFlags: response.integrityFlags,
  };
}

const matchCenterScopeKeySchema = z.object({ encounterId: z.string().min(1) });

/**
 * Invalidates only the encounter, competition, and derived projections affected by a result
 * selection or official result command, leaving unrelated competitions' caches intact.
 */
export async function invalidateEncounterResultProjections(
  queryClient: QueryClient,
  scope: EncounterMutationScope | undefined,
  options: { readonly officialResultChanged: boolean },
): Promise<void> {
  if (!scope) {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.encounters.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.activities.all }),
    ]);
    return;
  }

  const { organizationId, competitionId, encounterId } = scope;
  const tasks: Promise<void>[] = [
    queryClient.invalidateQueries({
      queryKey: queryKeys.encounters.all,
      predicate: (query) => {
        const [, kind, arg1, arg2] = query.queryKey;
        if (kind === "match-center") {
          const parsed = matchCenterScopeKeySchema.safeParse(arg1);
          return parsed.success && parsed.data.encounterId === encounterId;
        }
        if (
          kind === "view" ||
          kind === "official-selection" ||
          kind === "operator-selection" ||
          kind === "manual-candidates"
        ) {
          return arg1 === organizationId && arg2 === encounterId;
        }
        if (kind === "candidates" || kind === "provider-sync") {
          return arg1 === encounterId;
        }
        if (kind === "competition" || kind === "disputes") {
          return competitionId
            ? arg1 === organizationId && arg2 === competitionId
            : arg1 === organizationId;
        }
        return false;
      },
    }),
    queryClient.invalidateQueries({ queryKey: queryKeys.activities.all }),
  ];

  if (options.officialResultChanged) {
    tasks.push(queryClient.invalidateQueries({ queryKey: queryKeys.players.meNextEncounter() }));
    if (competitionId) {
      tasks.push(
        queryClient.invalidateQueries({
          queryKey: queryKeys.scheduling.currentFixture(organizationId, competitionId),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.statistics.all,
          predicate: (query) => {
            const key = query.queryKey;
            return key.includes(competitionId) || key[1] === "me";
          },
        }),
      );
    }
  }

  await Promise.all(tasks);
}

/**
 * One persisted selection read plus the command path every panel shares: a conflict
 * reloads the read, and an accepted command updates cached selection state and refreshes
 * only the affected encounter and competition projections.
 */
export function useSelectionRead<Intent>({
  enabled,
  encounterScope,
  preloaded,
  preloadedRefreshing = false,
  preloadedRefreshFailed = false,
  onPreloadedRefresh,
  queryKey,
  read,
  send,
}: {
  readonly enabled: boolean;
  readonly encounterScope?: EncounterMutationScope;
  readonly preloaded?: MatchCenterSelectionSectionDto;
  readonly preloadedRefreshing?: boolean;
  readonly preloadedRefreshFailed?: boolean;
  readonly onPreloadedRefresh?: () => Promise<void>;
  readonly queryKey: QueryKey;
  readonly read: (signal: AbortSignal) => Promise<OfficialSelectionViewDto>;
  readonly send: (attempt: Attempt<Intent>) => Promise<OfficialSelectionCommandResponse>;
}): SelectionRead<Intent> {
  const queryClient = useQueryClient();
  const useStandalone = preloaded === undefined;
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => read(signal),
    enabled: enabled && useStandalone,
    retry: shouldRetryQuery,
  });

  const reload = async () => {
    if (!useStandalone && onPreloadedRefresh) {
      await onPreloadedRefresh();
    } else {
      await query.refetch();
    }
  };
  const refresh = () => {
    void reload();
  };

  const submit = async (attempt: Attempt<Intent>): Promise<CommandOutcome> => {
    let response: OfficialSelectionCommandResponse;
    try {
      response = await send(attempt);
    } catch (error) {
      const outcome: CommandOutcome =
        error instanceof Error
          ? commandOutcomeOf(error)
          : { ok: false, failure: "unknown", code: null };
      if (!outcome.ok && outcome.failure === "conflict") await reload();
      return outcome;
    }
    if (useStandalone) {
      queryClient.setQueryData<OfficialSelectionViewDto>(queryKey, (current) =>
        current ? patchSelectionViewFromCommand(current, response) : current,
      );
    }
    await invalidateEncounterResultProjections(queryClient, encounterScope, {
      officialResultChanged: response.approvedResult !== null,
    });
    return selectionSuccess(response);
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
      submit,
    };
  }

  if (query.isError && isSelectionRefusal(query.error)) return { kind: "forbidden" };
  if (query.data) {
    return {
      kind: "ready",
      view: query.data,
      refreshing: query.isFetching,
      refreshFailed: query.isRefetchError,
      refresh,
      submit,
    };
  }
  if (query.isError) return { kind: "error", retry: refresh };
  return { kind: "loading" };
}
