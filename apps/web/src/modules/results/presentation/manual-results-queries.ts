import { useRef, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  CaptureManualCandidatesRequest,
  ListManualCandidatesResponse,
  ManualCandidateDto,
} from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { MS_PER_DAY, type ClockPort } from "@futrob/shared-kernel";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { shouldRetryQuery } from "@/shared/presentation/query/create-query-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { isRefusal } from "./encounter-queries.ts";
import { withCaptured, type ManualRead } from "./manual-results-model.ts";

/** `code` is null when the answer never arrived; sending the same content again is safe. */
export type CaptureOutcome =
  | { readonly ok: true; readonly candidates: readonly ManualCandidateDto[] }
  | { readonly ok: false; readonly code: string | null };

export type ManualResultsState = {
  readonly read: ManualRead;
  readonly capture: (request: CaptureManualCandidatesRequest) => Promise<CaptureOutcome>;
};

/**
 * Manual results of an Encounter; null while the competition gets them from EA. `readable`
 * is false for who may not see them: they get the restricted copy without a request.
 */
export function useManualResults(input: {
  readonly organizationId: string;
  readonly encounterId: string;
  readonly manual: boolean;
  readonly readable: boolean;
}): (ManualResultsState & { readonly refetch: () => Promise<void> }) | null {
  const { organizationId, encounterId, manual, readable } = input;
  const queryClient = useQueryClient();
  const queryKey = queryKeys.encounters.manualCandidates(organizationId, encounterId);
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      browserSdkClient().encounters.listManualCandidates(organizationId, encounterId, { signal }),
    enabled: manual && readable,
    staleTime: 0,
    retry: shouldRetryQuery,
  });
  const inFlight = useRef<Promise<CaptureOutcome> | null>(null);
  const mutation = useMutation({
    mutationFn: (request: CaptureManualCandidatesRequest) =>
      browserSdkClient().encounters.captureManualCandidates(organizationId, encounterId, request),
    onSuccess: async ({ candidates }) => {
      // A read that started before the capture must not drop it when it lands.
      await queryClient.cancelQueries({ queryKey, exact: true });
      queryClient.setQueryData<ListManualCandidatesResponse>(queryKey, (current) =>
        current ? withCaptured(current, candidates) : current,
      );
    },
  });
  if (!manual) return null;

  const refetch = async () => {
    if (readable) await query.refetch();
  };
  const refresh = () => void refetch();
  const read = ((): ManualRead => {
    if (!readable) return { kind: "forbidden" };
    if (query.isError && isRefusal(query.error)) return { kind: "forbidden" };
    if (query.data)
      return {
        kind: "ready",
        data: query.data,
        updatedAt: query.dataUpdatedAt,
        refreshing: query.isFetching,
        refreshFailed: query.isRefetchError,
        refresh,
      };
    return query.isError ? { kind: "error", retry: refresh } : { kind: "loading" };
  })();

  return {
    read,
    refetch,
    capture: (request) => {
      // A second submit before the first render answers with the attempt already sent.
      inFlight.current ??= (async (): Promise<CaptureOutcome> => {
        try {
          const { candidates } = await mutation.mutateAsync(request);
          return { ok: true, candidates };
        } catch (error) {
          return {
            ok: false,
            code: error instanceof FutrobApiError && error.status < 500 ? error.code : null,
          };
        } finally {
          inFlight.current = null;
        }
      })();
      return inFlight.current;
    },
  };
}

const systemClock: ClockPort = { now: () => new Date() };

/** Whether `startsAt` has arrived; wakes at that moment if the page stays open across it. */
export function useHasStarted(startsAt: string, clock: ClockPort = systemClock): boolean {
  const opensAt = Date.parse(startsAt);
  const started = () => clock.now().getTime() >= opensAt;
  return useSyncExternalStore(
    (notify) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      function schedule() {
        const delay = opensAt - clock.now().getTime();
        if (delay <= 0) return;
        timer = setTimeout(
          () => {
            notify();
            schedule();
          },
          Math.min(delay, MS_PER_DAY),
        );
      }
      schedule();
      return () => clearTimeout(timer);
    },
    started,
    started,
  );
}
