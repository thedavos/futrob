import { useReducer, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  CaptureManualCandidatesRequest,
  CaptureManualCandidatesResponse,
} from "@futrob/api-contracts";
import { FutrobApiError, isSelectionRefusal, referenceKey } from "@futrob/sdk";
import { getFutrobClient } from "@/modules/api/futrob-client";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";
import { manualDraftReducer } from "./manual-result";
import type { MatchCenterQueryValue, MatchScope } from "./match-center-query";

/**
 * The typed-in draft and its request. The owner outlives the form, so covering the screen or
 * refreshing permissions never loses what was typed. Capturing creates candidates only; the
 * same content returns the same candidates, which makes a retry safe.
 */
export function useManualCapture(scope: MatchScope) {
  const { organizationId, competitionId, encounterId } = scope;
  const client = useQueryClient();
  const generation = useSessionGeneration();
  const matchKey = mobileQueryKeys.matchCenter(
    generation,
    organizationId,
    competitionId,
    encounterId,
  );
  const [draft, dispatch] = useReducer(manualDraftReducer, {});
  const [open, setOpen] = useState<boolean | null>(null);
  const request = useMutation({
    retry: false,
    // A capture tapped offline fails now instead of being sent later.
    networkMode: "always",
    mutationFn: (input: CaptureManualCandidatesRequest) =>
      getFutrobClient().encounters.captureManualCandidates(organizationId, encounterId, input),
    onSuccess: ({ candidates }) => {
      // The dossier was not read again: keep its age, so nothing treats it as a fresh read.
      const updatedAt = client.getQueryState(matchKey)?.dataUpdatedAt;
      client.setQueryData<MatchCenterQueryValue>(
        matchKey,
        (value) => withCaptured(value, candidates),
        { updatedAt },
      );
    },
    onError: (error) => {
      if (isSelectionRefusal(error))
        return client.invalidateQueries({ queryKey: matchKey, exact: true });
    },
  });
  const { error } = request;
  return {
    draft,
    dispatch,
    open,
    setOpen,
    capture: request.mutate,
    pending: request.isPending,
    /** The server's code, or `unknown` when the request may have landed. */
    failure:
      error === null
        ? null
        : error instanceof FutrobApiError && error.status < 500
          ? { kind: "refused" as const, code: error.code }
          : { kind: "unknown" as const },
    clearFailure: request.reset,
  };
}

export type ManualCapture = ReturnType<typeof useManualCapture>;

function withCaptured(
  value: MatchCenterQueryValue | undefined,
  captured: CaptureManualCandidatesResponse["candidates"],
): MatchCenterQueryValue | undefined {
  if (value?.kind !== "ok" || value.manual?.status !== "ready") return value;
  const fresh = new Set(captured.map((entry) => referenceKey(entry.reference)));
  const { data } = value.manual;
  return {
    ...value,
    manual: {
      status: "ready",
      data: {
        ...data,
        candidates: [
          ...captured,
          ...data.candidates.filter((entry) => !fresh.has(referenceKey(entry.reference))),
        ],
      },
    },
  };
}
