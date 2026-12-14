import { useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AcceptScheduleChangeProposalRequest,
  CounterScheduleChangeProposalRequest,
  CreateScheduleChangeRequestBody,
  EncounterViewDto,
  RejectScheduleChangeProposalRequest,
  ResolveScheduleChangeRequestBody,
  ScheduleChangeCommandResponse,
  ScheduleChangeCreationOptionsDto,
  ScheduleChangeRequestDto,
} from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { getFutrobClient } from "@/modules/api/futrob-client";
import { onProductUnauthorizedFor } from "@/modules/identity/session-lifecycle";
import { getSession } from "@/modules/identity/session-store";
import {
  fetchMatchCenterQueryValue,
  type MatchCenterQueryValue,
} from "@/modules/match-center/match-center-query";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";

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

export type EncounterState =
  | { readonly kind: "loading" }
  | { readonly kind: "not_found" }
  | { readonly kind: "error"; readonly retry: () => void; readonly retrying: boolean }
  | { readonly kind: "ready"; readonly view: EncounterViewDto };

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

export interface EncounterScheduleChanges {
  readonly encounter: EncounterState;
  readonly changes: ScheduleChangesState;
}

/** 401 ends the session; 403 and 404 are refusals, never retried or shown as «no data». */
const isRefusal = (error: Error | null) =>
  error instanceof FutrobApiError && [401, 403, 404].includes(error.status);

async function read<Result>(load: () => Promise<Result>): Promise<Result> {
  // A 401 ends only the session that sent the request, never one signed in since.
  const token = (await getSession())?.token;
  try {
    return await load();
  } catch (error) {
    if (error instanceof FutrobApiError && error.status === 401 && token) {
      await onProductUnauthorizedFor(token, () => undefined);
    }
    throw error;
  }
}

/**
 * The Encounter and its schedule change requests, sharing the composite Match Center query
 * (`GET /match-center`, #406) so the Encounter screen performs a single read and refreshes
 * header + schedule changes together.
 */
export function useEncounterScheduleChanges({
  organizationId,
  competitionId,
  encounterId,
}: {
  readonly organizationId: string;
  readonly competitionId: string;
  readonly encounterId: string;
}): EncounterScheduleChanges {
  const generation = useSessionGeneration();
  const client = useQueryClient();
  const matchCenterKey = mobileQueryKeys.matchCenter(
    generation,
    organizationId,
    competitionId,
    encounterId,
  );
  const matchCenterQuery = useQuery<MatchCenterQueryValue>({
    queryKey: matchCenterKey,
    refetchOnMount: false,
    queryFn: ({ signal }) =>
      read(() =>
        fetchMatchCenterQueryValue({ organizationId, competitionId, encounterId }, signal),
      ),
    retry: (attempt, error) => !isRefusal(error) && attempt < 2,
  });
  const refused = matchCenterQuery.data?.kind === "refused";
  const matchCenter = matchCenterQuery.data?.kind === "ok" ? matchCenterQuery.data.data : undefined;
  const view = matchCenter?.encounter;
  const belongsHere = view?.competition.id === competitionId;

  const encounter: EncounterState = (() => {
    if (refused) return { kind: "not_found" };
    if (matchCenterQuery.isError && !view) {
      return {
        kind: "error",
        retry: () => void matchCenterQuery.refetch(),
        retrying: matchCenterQuery.isFetching,
      };
    }
    if (!view) return { kind: "loading" };
    if (!belongsHere) return { kind: "not_found" };
    return { kind: "ready", view };
  })();

  const changes: ScheduleChangesState = (() => {
    if (refused) return { kind: "forbidden" };
    if (matchCenterQuery.isError && !matchCenter) {
      return {
        kind: "error",
        retry: () => void matchCenterQuery.refetch(),
        retrying: matchCenterQuery.isFetching,
      };
    }
    if (!matchCenter || !belongsHere) return { kind: "loading" };
    if (matchCenter.scheduleChanges.status === "forbidden") return { kind: "forbidden" };
    // Success or failure, the Encounter and the list must show what the server now holds.
    const reread = () =>
      Promise.all([
        client.invalidateQueries({ queryKey: mobileQueryKeys.encounters(generation) }),
        client.invalidateQueries({ queryKey: mobileQueryKeys.playerHomeAll(generation) }),
      ]);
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
  })();

  return { encounter, changes };
}
