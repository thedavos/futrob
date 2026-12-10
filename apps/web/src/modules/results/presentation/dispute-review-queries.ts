import { useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  EncounterViewDto,
  MatchCenterSelectionSectionDto,
  OfficialSelectionCommandResponse,
} from "@futrob/api-contracts";
import { administrativeRequestOf } from "@futrob/sdk";
import { RESULT_PERMISSION } from "@futrob/results";
import { allowedPermissionSet, getEffectiveAccess } from "@/context/permissions.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import type { AdministrativeEntry } from "./administrative-entry.ts";
import type { DisputeReviewState, ReviewIntent } from "./dispute-review-section.tsx";
import { officialSelectionBrowserClient } from "./official-selection-browser-client.ts";
import { useSelectionRead } from "./official-selection-queries.ts";
import type { Attempt } from "./selection-draft.ts";

const APPROVES_RESULTS = [RESULT_PERMISSION.resultApprove];

/**
 * The operator's review panel. It exists only once server capabilities for this
 * Encounter say the actor approves results; while that answer is loading or failed
 * nothing is read or rendered. The dossier read and every decision are still checked
 * by the server.
 */
export function useDisputeReview({
  administrativeEntry = null,
  encounter,
  encounterId,
  organizationId,
  preloaded,
  preloadedRefreshing = false,
  preloadedRefreshFailed = false,
  onPreloadedRefresh,
}: {
  /** Administrative result an entry point asked to open, already filled in (#356). */
  readonly administrativeEntry?: AdministrativeEntry | null;
  /** Undefined until the Encounter is known to belong to the route's competition. */
  readonly encounter: EncounterViewDto | undefined;
  readonly encounterId: string;
  readonly organizationId: string;
  readonly preloaded?: {
    readonly canApproveResults: boolean;
    readonly selection: MatchCenterSelectionSectionDto;
  };
  readonly preloadedRefreshing?: boolean;
  readonly preloadedRefreshFailed?: boolean;
  readonly onPreloadedRefresh?: () => Promise<void>;
}): DisputeReviewState {
  const useStandalone = preloaded === undefined;
  const scope = { organizationId, competitionId: encounter?.competition.id, encounterId };
  const access = useQuery({
    queryKey: queryKeys.authorization.effectiveAccess(scope, APPROVES_RESULTS),
    queryFn: () => getEffectiveAccess(scope, APPROVES_RESULTS),
    enabled: encounter !== undefined && useStandalone,
    staleTime: 30_000,
  });
  const operates = useStandalone
    ? access.isSuccess && allowedPermissionSet(access.data).has(RESULT_PERMISSION.resultApprove)
    : preloaded.canApproveResults;

  const queryClient = useQueryClient();
  const read = useSelectionRead<ReviewIntent>({
    enabled: operates,
    preloaded: !useStandalone ? preloaded.selection : undefined,
    preloadedRefreshing,
    preloadedRefreshFailed,
    onPreloadedRefresh,
    queryKey: queryKeys.encounters.operatorSelection(organizationId, encounterId),
    read: (signal) =>
      officialSelectionBrowserClient().getOperatorOfficialSelection(organizationId, encounterId, {
        signal,
      }),
    send: (attempt) => sendDecision(organizationId, encounterId, attempt),
  });

  async function voidResult(officialResultId: string, reason: string) {
    await officialSelectionBrowserClient().voidOfficialResult(officialResultId, { reason });
    await queryClient.invalidateQueries({ queryKey: queryKeys.encounters.all });
  }

  return operates ? { kind: "visible", read, administrativeEntry, voidResult } : { kind: "hidden" };
}

function sendDecision(
  organizationId: string,
  encounterId: string,
  attempt: Attempt<ReviewIntent>,
): Promise<OfficialSelectionCommandResponse> {
  const results = officialSelectionBrowserClient();
  const { intent, expectedVersion, commandKey } = attempt;
  if (intent.kind === "record_administrative_result") {
    return results.recordAdministrativeResult(
      organizationId,
      encounterId,
      administrativeRequestOf({ intent, expectedVersion, commandKey }),
    );
  }
  const base = { expectedVersion, commandKey, reason: intent.reason };
  switch (intent.kind) {
    case "review_dispute":
      return results.reviewMatchDispute(organizationId, encounterId, base);
    case "approve_proposal":
      return results.resolveMatchDispute(organizationId, encounterId, {
        ...base,
        decision: intent.acknowledgeIntegrityFlags
          ? {
              type: "approve_proposal",
              proposalId: intent.proposalId,
              acknowledgeIntegrityFlags: true,
            }
          : { type: "approve_proposal", proposalId: intent.proposalId },
      });
    case "return_to_selection":
      return results.resolveMatchDispute(organizationId, encounterId, {
        ...base,
        decision: { type: "return_to_selection" },
      });
    default: {
      const exhaustive: never = intent;
      return exhaustive;
    }
  }
}
