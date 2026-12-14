import { useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  MatchCenterScheduleChangesSectionDto,
  ScheduleChangeCommandResponse,
} from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { shouldRetryQuery } from "@/shared/presentation/query/create-query-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { scheduleChangeBrowserClient } from "./schedule-change-browser-client.ts";
import type { ScheduleChangeCommands, ScheduleChangesState } from "./schedule-changes-section.tsx";

const requestKey = (encounterId: string) =>
  [...queryKeys.encounters.all, "schedule-change-requests", encounterId] as const;

export function useScheduleChanges(
  encounterId: string,
  enabled: boolean,
  options: {
    readonly preloaded?: MatchCenterScheduleChangesSectionDto;
    readonly preloadedRefreshing?: boolean;
    readonly preloadedRefreshFailed?: boolean;
    readonly onPreloadedRefresh?: () => Promise<void>;
  } = {},
): ScheduleChangesState {
  const client = useQueryClient();
  const useStandalone = options.preloaded === undefined;
  const query = useQuery({
    queryKey: requestKey(encounterId),
    queryFn: ({ signal }) =>
      scheduleChangeBrowserClient().listScheduleChangeRequests(encounterId, { signal }),
    enabled: enabled && useStandalone,
    retry: shouldRetryQuery,
  });
  const refresh = () => {
    if (options.onPreloadedRefresh) {
      void options.onPreloadedRefresh();
    } else {
      void query.refetch();
    }
  };

  const makeCommands = (): ScheduleChangeCommands => {
    const reread = () =>
      Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.encounters.all }),
        client.invalidateQueries({ queryKey: queryKeys.scheduling.all }),
        client.invalidateQueries({ queryKey: queryKeys.activities.all }),
        client.invalidateQueries({ queryKey: queryKeys.players.meNextEncounter() }),
      ]);
    const runAndRead = async <Result>(command: () => Promise<Result>): Promise<Result> => {
      let result: Result;
      try {
        result = await command();
      } catch (error) {
        // A failure reaches the form now; the reread (and its retries) must not hold it back.
        void reread();
        throw error;
      }
      await reread();
      return result;
    };
    const run = async (command: () => Promise<ScheduleChangeCommandResponse>) => {
      await runAndRead(command);
    };
    const api = scheduleChangeBrowserClient();
    return {
      create: (body) => runAndRead(() => api.createScheduleChangeRequest(encounterId, body)),
      accept: (target, body) =>
        run(() => api.acceptScheduleChangeProposal({ encounterId, ...target }, body)),
      reject: (target, body) =>
        run(() => api.rejectScheduleChangeProposal({ encounterId, ...target }, body)),
      counter: (target, body) =>
        run(() => api.counterScheduleChangeProposal({ encounterId, ...target }, body)),
      resolve: (requestId, body) =>
        run(() => api.resolveScheduleChangeRequest(encounterId, requestId, body)),
    };
  };

  if (!useStandalone) {
    if (options.preloaded.status === "forbidden") return { kind: "forbidden" };
    return {
      kind: "ready",
      requests: options.preloaded.data.requests,
      creation: options.preloaded.data.creation,
      refreshing: options.preloadedRefreshing ?? false,
      refreshFailed: options.preloadedRefreshFailed ?? false,
      refresh,
      commands: makeCommands(),
    };
  }

  const refused =
    query.error instanceof FutrobApiError && [401, 403, 404].includes(query.error.status);
  if (refused) return { kind: "forbidden" };
  if (query.data) {
    return {
      kind: "ready",
      requests: query.data.requests,
      creation: query.data.creation,
      refreshing: query.isFetching,
      refreshFailed: query.isRefetchError,
      refresh,
      commands: makeCommands(),
    };
  }
  if (query.isError) return { kind: "error", retry: refresh };
  return { kind: "loading" };
}
