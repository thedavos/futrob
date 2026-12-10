import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  EncounterProviderSyncDto,
  RequestEncounterProviderSyncResponse,
} from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { shouldRetryQuery } from "@/shared/presentation/query/create-query-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";

/** Often enough to show candidates soon after EA answers; a sync takes seconds. */
const SYNCING_POLL_MS = 3_000;

/** Why the last «Sincronizar con EA» was refused; an upsell renders the plan alert. */
export type ProviderSyncFailure = { readonly upsell: string } | { readonly code: string };

export type ProviderSyncState = {
  /** Undefined until the first read answers. */
  readonly status: EncounterProviderSyncDto | undefined;
  readonly requesting: boolean;
  readonly failure: ProviderSyncFailure | null;
  readonly organizationId: string;
  readonly request: () => void;
};

/**
 * The Encounter's EA sync, polled while it runs. When a poll sees it finish, the candidate
 * list is refetched in that same step, so new EA matches appear without a reload and a
 * failed sync leaves the stored candidates in place.
 */
export function useEncounterProviderSync(input: {
  readonly encounterId: string;
  readonly organizationId: string;
  /** Only an actor who sees the candidates may sync them. */
  readonly enabled: boolean;
  /** Preloaded from `GET /match-center`: avoids a duplicate initial poll unless syncing/cooling down. */
  readonly preloadedStatus?: EncounterProviderSyncDto | null;
}): ProviderSyncState | undefined {
  const queryClient = useQueryClient();
  const statusKey = queryKeys.encounters.providerSync(input.encounterId);
  const candidatesKey = queryKeys.encounters.candidates(input.encounterId);
  const matchCenterKey = queryKeys.encounters.matchCenter(input.organizationId, input.encounterId);

  const sync = useMutation({
    mutationFn: () => browserSdkClient().encounters.requestProviderSync(input.encounterId),
    onSuccess: async (requested) => {
      // A read sent before this request would land after it and stop the polling.
      await queryClient.cancelQueries({ queryKey: statusKey });
      queryClient.setQueryData(statusKey, requested.sync);
    },
    onError: (error) => {
      // A club was unlinked meanwhile: the candidate list explains which Team lacks one.
      if (error instanceof FutrobApiError && error.status === 409) {
        void Promise.all([
          queryClient.invalidateQueries({ queryKey: candidatesKey }),
          queryClient.invalidateQueries({ queryKey: matchCenterKey }),
        ]);
      }
    },
  });

  const hasPreloaded = input.preloadedStatus !== undefined;
  const activeStatus = sync.data?.sync ?? input.preloadedStatus ?? undefined;
  const shouldPoll = input.enabled && (!hasPreloaded || pollDelay(activeStatus) !== false);

  const status = useQuery({
    queryKey: statusKey,
    queryFn: async ({ signal }) => {
      const previous =
        queryClient.getQueryData<EncounterProviderSyncDto>(statusKey) ??
        input.preloadedStatus ??
        undefined;
      const next = await browserSdkClient().encounters.getProviderSync(input.encounterId, {
        signal,
      });
      if (previous?.state === "syncing" && next.state !== "syncing") {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: candidatesKey }),
          queryClient.invalidateQueries({ queryKey: matchCenterKey }),
        ]);
      }
      return next;
    },
    enabled: shouldPoll,
    initialData: input.preloadedStatus ?? undefined,
    staleTime: hasPreloaded ? SYNCING_POLL_MS : 0,
    retry: shouldRetryQuery,
    refetchInterval: (query) => pollDelay(query.state.data),
  });

  if (
    !input.enabled ||
    (hasPreloaded && input.preloadedStatus === null) ||
    isRefusal(status.error)
  ) {
    return undefined;
  }
  return {
    status: status.data ?? input.preloadedStatus ?? undefined,
    requesting: sync.isPending,
    failure: sync.error ? failureOf(sync.error) : partialFailureOf(sync.data),
    organizationId: input.organizationId,
    request: () => sync.mutate(),
  };
}

/** Polls while syncing, and once more when the cooldown ends so the action comes back. */
function pollDelay(status: EncounterProviderSyncDto | undefined): number | false {
  if (status?.state === "syncing") return SYNCING_POLL_MS;
  if ((status?.state === "succeeded" || status?.state === "failed") && status.cooldownUntil) {
    return Math.max(1_000, new Date(status.cooldownUntil).getTime() - Date.now());
  }
  return false;
}

/** Who cannot sync, or an Encounter that cannot be synced, gets no action at all. */
function isRefusal(error: Error | null): boolean {
  return error instanceof FutrobApiError && [401, 403, 404, 409].includes(error.status);
}

/** Jobs started, but the quota ran out before every club and mode. */
function partialFailureOf(
  requested: RequestEncounterProviderSyncResponse | undefined,
): ProviderSyncFailure | null {
  return requested?.quotaExhausted ? { upsell: requested.quotaExhausted.code } : null;
}

function failureOf(error: Error): ProviderSyncFailure {
  if (!(error instanceof FutrobApiError)) return { code: "fallback" };
  return error.status === 402 ? { upsell: error.code } : { code: error.code };
}
