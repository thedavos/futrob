import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FutrobApiError } from "@futrob/sdk";
import { shouldRetryQuery } from "@/shared/presentation/query/create-query-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { scheduleChangeBrowserClient } from "./schedule-change-browser-client.ts";
import type { ScheduleChangeCommands, ScheduleChangesState } from "./schedule-changes-section.tsx";

const requestKey = (encounterId: string) =>
  [...queryKeys.encounters.all, "schedule-change-requests", encounterId] as const;

export function useScheduleChanges(encounterId: string, enabled: boolean): ScheduleChangesState {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: requestKey(encounterId),
    queryFn: ({ signal }) =>
      scheduleChangeBrowserClient().listScheduleChangeRequests(encounterId, { signal }),
    enabled,
    retry: shouldRetryQuery,
  });
  const refresh = () => {
    void query.refetch();
  };
  const refused =
    query.error instanceof FutrobApiError && [401, 403, 404].includes(query.error.status);
  if (refused) return { kind: "forbidden" };
  if (query.data) {
    // Success or failure, the hero, slots and list must show what the server now holds. A
    // reschedule moves the encounter's time (encounter reads, the fixture calendar, the
    // player's next encounter) and opens or closes pending actions (activities); nothing in
    // the competition draft, listing or roster depends on it.
    const reread = () =>
      Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.encounters.all }),
        client.invalidateQueries({ queryKey: queryKeys.scheduling.all }),
        client.invalidateQueries({ queryKey: queryKeys.activities.all }),
        client.invalidateQueries({ queryKey: queryKeys.players.meNextEncounter() }),
      ]);
    const run = async <Result>(command: () => Promise<Result>): Promise<void> => {
      try {
        await command();
      } catch (error) {
        // A failure reaches the form now; the reread (and its retries) must not hold it back.
        void reread();
        throw error;
      }
      await reread();
    };
    const api = scheduleChangeBrowserClient();
    const commands: ScheduleChangeCommands = {
      create: (body) => run(() => api.createScheduleChangeRequest(encounterId, body)),
      accept: (target, body) =>
        run(() => api.acceptScheduleChangeProposal({ encounterId, ...target }, body)),
      reject: (target, body) =>
        run(() => api.rejectScheduleChangeProposal({ encounterId, ...target }, body)),
      counter: (target, body) =>
        run(() => api.counterScheduleChangeProposal({ encounterId, ...target }, body)),
      resolve: (requestId, body) =>
        run(() => api.resolveScheduleChangeRequest(encounterId, requestId, body)),
    };
    return {
      kind: "ready",
      requests: query.data.requests,
      creation: query.data.creation,
      refreshing: query.isFetching,
      refreshFailed: query.isRefetchError,
      refresh,
      commands,
    };
  }
  if (query.isError) return { kind: "error", retry: refresh };
  return { kind: "loading" };
}
