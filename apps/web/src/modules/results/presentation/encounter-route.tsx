"use client";

import { useScheduleChanges } from "@/modules/scheduling/presentation/schedule-change-queries.ts";
import type { AdministrativeEntry } from "./administrative-entry.ts";
import { useDisputeReview } from "./dispute-review-queries.ts";
import type { EncounterListReturn } from "./encounter-list-return.ts";
import type { CandidatesState } from "./encounter-candidates.tsx";
import { EncounterPageView, type EncounterState } from "./encounter-page.tsx";
import { useEncounterProviderSync } from "./encounter-provider-sync-queries.ts";
import { useContext } from "react";
import { SessionActorContext } from "@/shared/presentation/query/session-actor.ts";
import type { MatchCenterScope } from "@/shared/presentation/query/query-keys.ts";
import { useManualResults } from "./manual-results-queries.ts";
import { useMatchCenterQuery } from "./match-center-query.ts";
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
  const actorId = useContext(SessionActorContext);
  const scope = { actorId, organizationId, competitionId, encounterId };
  return <EncounterBody key={JSON.stringify(scope)} scope={scope} {...props} />;
}

function EncounterBody({
  scope,
  administrativeEntry = null,
  competitionId,
  encounterId,
  listReturn,
  organizationId,
}: EncounterRouteProps & { scope: MatchCenterScope }) {
  const {
    query: matchCenterQuery,
    detail: matchCenter,
    header,
    refusal,
  } = useMatchCenterQuery(scope);
  const view = matchCenter?.encounter;
  const belongsHere =
    view?.competition.id === competitionId &&
    view.competition.organizationId === organizationId &&
    view.encounterId === encounterId;
  const manual = belongsHere && matchCenter?.resultSource === "manual";
  const access = matchCenter?.access;
  const manualResults = useManualResults({
    organizationId,
    encounterId,
    manual,
    readable:
      matchCenter?.candidates.status !== "forbidden" ||
      access?.homeCanPropose === true ||
      access?.awayCanPropose === true ||
      access?.canApproveResults === true,
  });
  // A proposal names scores by reference: read both, or a new one looks like a missing score.
  const refetchMatchCenter = async () => {
    await Promise.all([matchCenterQuery.refetch(), manualResults?.refetch()]);
  };

  const scheduleChanges = useScheduleChanges(encounterId, belongsHere, {
    preloaded: belongsHere ? matchCenter?.scheduleChanges : undefined,
    preloadedRefreshing: matchCenterQuery.isFetching,
    preloadedRefreshFailed: matchCenterQuery.isRefetchError,
    onPreloadedRefresh: refetchMatchCenter,
  });

  const candidatesReady =
    belongsHere &&
    !manual &&
    matchCenter?.candidates.status === "ready" &&
    matchCenter.candidates.data.status === "ready";

  const providerSync = useEncounterProviderSync({
    scope,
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
    if (refusal) return { kind: refusal, retry: () => void matchCenterQuery.refetch() };
    if (matchCenterQuery.isError && !view) {
      return { kind: "error", retry: () => void matchCenterQuery.refetch() };
    }
    if (!view) return { kind: "loading", header };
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
      manualResults={manualResults}
      scheduleChanges={scheduleChanges}
      teamSelection={teamSelection}
      competitionId={competitionId}
      encounter={encounter}
      listReturn={listReturn}
      organizationId={organizationId}
    />
  );
}
