import type {
  AcceptScheduleChangeProposalRequest,
  CounterScheduleChangeProposalRequest,
  CreateScheduleChangeRequestBody,
  RejectScheduleChangeProposalRequest,
  ResolveScheduleChangeRequestBody,
  ScheduleChangeCommandResponse,
  ScheduleChangeCreationOptionsDto,
  ScheduleChangeRequestDto,
} from "@futrob/api-contracts";
import { getFutrobClient } from "@/modules/api/futrob-client";
import {
  useRefreshEncounterReads,
  type MatchScope,
  type useMatchDetail,
} from "@/modules/match-center/match-center-query";

export interface ProposalTarget {
  readonly requestId: string;
  readonly proposalId: string;
}

/** Every command rereads the Encounter, its requests and the player's next Encounter. */
export interface ScheduleChangeCommands {
  readonly create: (body: CreateScheduleChangeRequestBody) => Promise<ScheduleChangeRequestDto>;
  readonly accept: (
    target: ProposalTarget,
    body: AcceptScheduleChangeProposalRequest,
  ) => Promise<void>;
  readonly reject: (
    target: ProposalTarget,
    body: RejectScheduleChangeProposalRequest,
  ) => Promise<void>;
  readonly counter: (
    target: ProposalTarget,
    body: CounterScheduleChangeProposalRequest,
  ) => Promise<void>;
  readonly resolve: (requestId: string, body: ResolveScheduleChangeRequestBody) => Promise<void>;
}

export type ScheduleChangesState =
  | { readonly kind: "loading" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "error"; readonly retry: () => void; readonly retrying: boolean }
  | {
      readonly kind: "ready";
      readonly requests: readonly ScheduleChangeRequestDto[];
      readonly creation: ScheduleChangeCreationOptionsDto;
      readonly refreshing: boolean;
      readonly refreshFailed: boolean;
      readonly refresh: () => void;
      readonly commands: ScheduleChangeCommands;
    };

/** Consume the parent's authorized read. A second query observer can otherwise
 * reuse an identical cached object while the screen waits for a fresh response. */
export function useEncounterScheduleChanges(
  scope: MatchScope,
  { query: matchCenterQuery, matchCenter, refused }: ReturnType<typeof useMatchDetail>,
): ScheduleChangesState {
  const { encounterId } = scope;
  const refresh = useRefreshEncounterReads(scope);
  if (refused) return { kind: "forbidden" };
  if (matchCenterQuery.isError && !matchCenter) {
    return {
      kind: "error",
      retry: () => void matchCenterQuery.refetch(),
      retrying: matchCenterQuery.isFetching,
    };
  }
  if (!matchCenter) return { kind: "loading" };
  if (matchCenter.scheduleChanges.status === "forbidden") return { kind: "forbidden" };
  // Success or failure, the Encounter and the list must show what the server now holds.
  const reread = () => refresh("schedule");
  const runAndRead = async <Result>(command: () => Promise<Result>): Promise<Result> => {
    let result: Result;
    try {
      result = await command();
    } catch (error) {
      // The form hears about the failure now; the reread must not hold it back.
      void reread();
      throw error;
    }
    await reread();
    return result;
  };
  const run = async (command: () => Promise<ScheduleChangeCommandResponse>) => {
    await runAndRead(command);
  };
  const api = getFutrobClient().encounters;
  return {
    kind: "ready",
    requests: matchCenter.scheduleChanges.data.requests,
    creation: matchCenter.scheduleChanges.data.creation,
    refreshing: matchCenterQuery.isFetching,
    refreshFailed: matchCenterQuery.isRefetchError,
    // The header and the answer dialogs read the Encounter's schedule, so one refetch updates both.
    refresh: () => {
      void matchCenterQuery.refetch();
    },
    commands: {
      create: (body) => runAndRead(() => api.createScheduleChangeRequest(encounterId, body)),
      accept: (target, body) =>
        run(() => api.acceptScheduleChangeProposal({ encounterId, ...target }, body)),
      reject: (target, body) =>
        run(() => api.rejectScheduleChangeProposal({ encounterId, ...target }, body)),
      counter: (target, body) =>
        run(() => api.counterScheduleChangeProposal({ encounterId, ...target }, body)),
      resolve: (requestId, body) =>
        run(() => api.resolveScheduleChangeRequest(encounterId, requestId, body)),
    },
  };
}
