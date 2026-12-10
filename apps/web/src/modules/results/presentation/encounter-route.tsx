"use client";

import { useScheduleChanges } from "@/modules/scheduling/presentation/schedule-change-queries.ts";
import type { AdministrativeEntry } from "./administrative-entry.ts";
import { useDisputeReview } from "./dispute-review-queries.ts";
import type { EncounterListReturn } from "./encounter-list-return.ts";
import type { CandidatesState } from "./encounter-candidates.tsx";
import { EncounterPageView, type EncounterState } from "./encounter-page.tsx";
import { useEncounterProviderSync } from "./encounter-provider-sync-queries.ts";
import { isRefusal, useMatchCenterQuery } from "./encounter-queries.ts";
import { useTeamSelection } from "./team-selection-queries.ts";

type EncounterRouteProps = {
  /** Administrative result an entry point asked to open, already filled in (#356). */
  readonly administrativeEntry?: AdministrativeEntry | null;
  readonly competitionId: string;
  readonly encounterId: string;
  /** The list the Match Center was opened from; null for a direct visit. */
  readonly listReturn?: EncounterListReturn | null;
  readonly organizationId: string;
};

/**
 * The router keeps this component mounted when only the params change, so every draft,
 * acting side and pending or refused command lives below a key on the Encounter's
 * identity: moving to another Encounter starts clean, while errors and refetches of the
 * same one keep what the user typed.
 */
export function EncounterRoute(props: EncounterRouteProps) {
  const { competitionId, encounterId, organizationId } = props;
  return <EncounterBody key={`${organizationId}:${competitionId}:${encounterId}`} {...props} />;
}

function EncounterBody({
  administrativeEntry = null,
  competitionId,
  encounterId,
  listReturn,
  organizationId,
}: EncounterRouteProps) {
  const matchCenterQuery = useMatchCenterQuery(organizationId, encounterId);
  const matchCenter = matchCenterQuery.data;
  const view = matchCenter?.encounter;
  const belongsHere = view?.competition.id === competitionId;
  const refetchMatchCenter = async () => {
    await matchCenterQuery.refetch();
  };

  const scheduleChanges = useScheduleChanges(encounterId, belongsHere, {
    preloaded: belongsHere ? matchCenter?.scheduleChanges : undefined,
    preloadedRefreshing: matchCenterQuery.isFetching,
    preloadedRefreshFailed: matchCenterQuery.isRefetchError,
    onPreloadedRefresh: refetchMatchCenter,
  });

  const candidatesReady =
    belongsHere &&
    matchCenter?.candidates.status === "ready" &&
    matchCenter.candidates.data.status === "ready";

  const providerSync = useEncounterProviderSync({
    encounterId,
    organizationId,
    enabled: candidatesReady,
    preloadedStatus: belongsHere ? (matchCenter?.providerSync ?? null) : undefined,
  });

  const teamSelection = useTeamSelection({
    encounter: belongsHere ? view : undefined,
    encounterId,
    organizationId,
    preloaded:
      belongsHere && matchCenter
        ? { access: matchCenter.access, selections: matchCenter.teamSelections }
        : undefined,
    preloadedRefreshing: matchCenterQuery.isFetching,
    preloadedRefreshFailed: matchCenterQuery.isRefetchError,
    onPreloadedRefresh: refetchMatchCenter,
  });

  const disputeReview = useDisputeReview({
    administrativeEntry,
    encounter: belongsHere ? view : undefined,
    encounterId,
    organizationId,
    preloaded:
      belongsHere && matchCenter
        ? {
            canApproveResults: matchCenter.access.canApproveResults,
            selection: matchCenter.operatorSelection,
          }
        : undefined,
    preloadedRefreshing: matchCenterQuery.isFetching,
    preloadedRefreshFailed: matchCenterQuery.isRefetchError,
    onPreloadedRefresh: refetchMatchCenter,
  });

  const encounter: EncounterState = (() => {
    // A failed refresh of a cached Encounter keeps the page (and its drafts) mounted;
    // only a refusal, or an error with nothing cached, takes the whole page down.
    const refusal = matchCenterQuery.isError ? isRefusal(matchCenterQuery.error) : null;
    if (matchCenterQuery.isError && (refusal || !view)) {
      return { kind: refusal ?? "error", retry: () => void matchCenterQuery.refetch() };
    }
    if (!view) return { kind: "loading" };
    if (!belongsHere) return { kind: "not_found" };
    return {
      kind: "ready",
      view,
      refresh: {
        refreshing: matchCenterQuery.isFetching,
        refreshFailed: matchCenterQuery.isRefetchError,
        refresh: () => void matchCenterQuery.refetch(),
      },
    };
  })();

  const candidates: CandidatesState = (() => {
    if (!belongsHere || !matchCenter) {
      return matchCenterQuery.isError
        ? { kind: "error", retry: () => void matchCenterQuery.refetch() }
        : { kind: "loading" };
    }
    if (matchCenter.candidates.status === "forbidden") return { kind: "forbidden" };
    if (matchCenter.candidates.status === "unavailable") {
      return { kind: "error", retry: () => void matchCenterQuery.refetch() };
    }
    return {
      kind: "ready",
      data: matchCenter.candidates.data,
      updatedAt: matchCenterQuery.dataUpdatedAt,
      refreshing: matchCenterQuery.isFetching,
      refreshFailed: matchCenterQuery.isRefetchError,
      refresh: () => void matchCenterQuery.refetch(),
      sync: providerSync,
    };
  })();

  return (
    <EncounterPageView
      candidates={candidates}
      disputeReview={disputeReview}
      scheduleChanges={scheduleChanges}
      teamSelection={teamSelection}
      competitionId={competitionId}
      encounter={encounter}
      listReturn={listReturn}
      organizationId={organizationId}
    />
  );
}
