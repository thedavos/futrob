import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type {
  EncounterViewDto,
  EncounterProviderSyncDto,
  ListEncounterCandidatesResponse,
  ListManualCandidatesResponse,
  MatchCenterSelectionSectionDto,
  OfficialSelectionCommandResponse,
  VoidOfficialResultResponse,
} from "@futrob/api-contracts";
import {
  type AdministrativeIntent,
  beginAttempt,
  commandOutcomeOf,
  selectionSuccess,
  isSelectionRefusal,
  matchCenterTeamSides,
  sendOperatorIntent,
  sendTeamIntent,
  type Attempt,
  type CommandOutcome,
  type LifecycleEvent,
  type OperatorIntent,
  type SelectionRead,
  type Submission,
  type TeamIntent,
} from "@futrob/sdk";
import { randomUUID } from "expo-crypto";
import { getFutrobClient } from "@/modules/api/futrob-client";
import {
  useEncounterScheduleChanges,
  type ScheduleChangesState,
} from "@/modules/scheduling/use-schedule-changes";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";
import {
  useMatchDetail,
  useRefreshEncounterReads,
  useResolvePermission,
  type MatchScope,
} from "./match-center-query";

export type TeamSide = "home" | "away";

export type EncounterState =
  | { readonly kind: "loading"; readonly header?: { home: string; away: string } }
  | { readonly kind: "not_found" }
  | { readonly kind: "error"; readonly retry: () => void; readonly retrying: boolean }
  | { readonly kind: "ready"; readonly view: EncounterViewDto };

export type CandidatesState =
  | { readonly kind: "loading" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "error"; readonly retry: () => void; readonly retrying: boolean }
  | {
      readonly kind: "ready";
      readonly data: ListEncounterCandidatesResponse;
      readonly sync: EncounterProviderSyncDto | null;
      readonly updatedAt: number;
      readonly refreshing: boolean;
      readonly refreshFailed: boolean;
      readonly refresh: () => void;
    };

/** Where a `manual` competition gets its results, in place of the EA candidates. */
export type ManualState =
  | { readonly kind: "forbidden" }
  | { readonly kind: "error"; readonly retry: () => void; readonly retrying: boolean }
  | {
      readonly kind: "ready";
      readonly data: ListManualCandidatesResponse;
      readonly readAt: number;
      readonly refreshing: boolean;
      readonly refresh: () => void;
    };

/** `hidden` covers both «not a representative» and «not known yet»: nothing renders. */
export type TeamPanelState =
  | { readonly kind: "hidden" }
  | {
      readonly kind: "visible";
      readonly resolve: "checking" | "denied" | "failed" | "ready";
      readonly side: TeamSide;
      /** Sides the actor's server capabilities say it speaks for. */
      readonly sides: readonly TeamSide[];
      readonly choose: (side: TeamSide) => void;
      readonly read: SelectionRead<TeamIntent>;
    };

export type VoidIntent = {
  readonly kind: "void";
  readonly officialResultId: string;
  readonly reason: string;
};

export type ReviewIntent = OperatorIntent | AdministrativeIntent | VoidIntent;

export type ReviewPanelState =
  | { readonly kind: "hidden" }
  | { readonly kind: "visible"; readonly read: SelectionRead<ReviewIntent> };

export interface MatchCenter {
  readonly cover: EncounterState | null;
  readonly changes: ScheduleChangesState;
  readonly encounter: EncounterState;
  readonly candidates: CandidatesState;
  /** Set only for a competition whose results are typed in. */
  readonly manual: ManualState | null;
  readonly team: TeamPanelState;
  readonly review: ReviewPanelState;
}

/**
 * 403 and 404 are refusals, never retried or shown as «no data». A 401 ends the session in the
 * transport (`getFutrobClient`), and only when the rejected bearer is still the stored one.
 */
const retryUnlessRefused = (attempt: number, error: Error) =>
  !isSelectionRefusal(error) && attempt < 2;

/**
 * The Match Center of one Encounter loaded in one composite request (`GET /match-center`, #406):
 * encounter view, candidates, batched section/team/operator capabilities and official selection
 * dossiers return together while every mutation still re-authorizes on the server.
 */
export function useMatchCenter(scope: MatchScope): MatchCenter {
  const { organizationId, competitionId, encounterId } = scope;
  const refresh = useRefreshEncounterReads(scope);
  const [chosenSide, setChosenSide] = useState<TeamSide | null>(null);

  const detail = useMatchDetail(scope);
  const changes = useEncounterScheduleChanges(scope, detail);
  const { query: matchCenterQuery, refused, matchCenter, header, active } = detail;
  const view = matchCenter?.encounter;
  const belongsHere = view?.competition.id === competitionId;

  const sides: readonly TeamSide[] =
    belongsHere && matchCenter
      ? matchCenterTeamSides({
          access: matchCenter.access,
          selections: matchCenter.teamSelections,
        })
      : [];
  const side = chosenSide && sides.includes(chosenSide) ? chosenSide : (sides[0] ?? null);
  const actingTeamId = belongsHere && view && side ? view[side].teamId : "";
  const operates = belongsHere && matchCenter?.access.canApproveResults === true;

  const reread = () => refresh("result");
  const reloadMatchCenter = async () => {
    await matchCenterQuery.refetch();
  };
  const results = () => getFutrobClient().results;

  const teamSection = belongsHere && matchCenter && side ? matchCenter.teamSelections[side] : null;
  const resolve = useResolvePermission(
    scope,
    actingTeamId,
    teamSection,
    matchCenterQuery.dataUpdatedAt,
  );
  const teamRead = buildSelectionRead<TeamIntent>({
    section: resolve.section,
    refreshing: matchCenterQuery.isFetching,
    refreshFailed: matchCenterQuery.isRefetchError,
    reload: reloadMatchCenter,
    reread,
    send: (attempt) =>
      sendTeamIntent(results(), { organizationId, encounterId, actingTeamId }, attempt),
  });

  const reviewRead = buildSelectionRead<ReviewIntent>({
    section: belongsHere && matchCenter ? matchCenter.operatorSelection : null,
    refreshing: matchCenterQuery.isFetching,
    refreshFailed: matchCenterQuery.isRefetchError,
    reload: reloadMatchCenter,
    reread,
    send: ({ intent, ...attempt }) =>
      intent.kind === "void"
        ? results().voidOfficialResult(intent.officialResultId, { reason: intent.reason })
        : sendOperatorIntent(results(), { organizationId, encounterId }, { ...attempt, intent }),
  });

  const encounter: EncounterState = (() => {
    if (refused) return { kind: "not_found" };
    if (matchCenterQuery.isError && !view) {
      return {
        kind: "error",
        retry: () => void matchCenterQuery.refetch(),
        retrying: matchCenterQuery.isFetching,
      };
    }
    if (!view) return { kind: "loading", header };
    if (!belongsHere) return { kind: "not_found" };
    return { kind: "ready", view };
  })();

  const candidates: CandidatesState = (() => {
    if (refused) return { kind: "forbidden" };
    if (!belongsHere || !matchCenter) {
      if (matchCenterQuery.isError) {
        return {
          kind: "error",
          retry: () => void matchCenterQuery.refetch(),
          retrying: matchCenterQuery.isFetching,
        };
      }
      return { kind: "loading" };
    }
    if (matchCenter.candidates.status === "forbidden") {
      return { kind: "forbidden" };
    }
    if (matchCenter.candidates.status === "unavailable") {
      return {
        kind: "error",
        retry: () => void matchCenterQuery.refetch(),
        retrying: matchCenterQuery.isFetching,
      };
    }
    return {
      kind: "ready",
      data: matchCenter.candidates.data,
      sync: matchCenter.providerSync,
      updatedAt: matchCenterQuery.dataUpdatedAt,
      refreshing: matchCenterQuery.isFetching,
      refreshFailed: matchCenterQuery.isRefetchError,
      refresh: () => void matchCenterQuery.refetch(),
    };
  })();

  const manual: ManualState | null = (() => {
    if (!belongsHere || !detail.manual) return null;
    const read = detail.manual;
    const refetch = () => void matchCenterQuery.refetch();
    if (read.status === "forbidden") return { kind: "forbidden" };
    if (read.status === "unavailable")
      return { kind: "error", retry: refetch, retrying: matchCenterQuery.isFetching };
    return {
      kind: "ready",
      data: read.data,
      readAt: matchCenterQuery.dataUpdatedAt,
      refreshing: matchCenterQuery.isFetching,
      refresh: refetch,
    };
  })();

  const team: TeamPanelState =
    side &&
    actingTeamId &&
    !(operates && reviewRead.kind !== "forbidden" && teamRead.kind === "forbidden")
      ? {
          kind: "visible",
          resolve: resolve.status,
          side,
          sides,
          choose: setChosenSide,
          read: teamRead,
        }
      : { kind: "hidden" };
  const review: ReviewPanelState = operates
    ? { kind: "visible", read: reviewRead }
    : { kind: "hidden" };

  // Keep the permission-scoped draft owner mounted, but take the evidence
  // and dialogs off screen until the foreground read has been authorized.
  const [suspended, setSuspended] = useState<typeof matchCenter>();
  if (!active && suspended !== matchCenter) setSuspended(matchCenter);
  if (active && suspended && suspended !== matchCenter && resolve.status !== "checking") {
    setSuspended(undefined);
  }
  const rechecking = !active || suspended !== undefined;
  const cover: EncounterState | null =
    !rechecking || !view
      ? null
      : matchCenterQuery.isError
        ? {
            kind: "error",
            retry: () => void matchCenterQuery.refetch(),
            retrying: matchCenterQuery.isFetching,
          }
        : { kind: "loading" };
  return { encounter, candidates, manual, team, review, cover, changes };
}

function buildSelectionRead<Intent>({
  section,
  refreshing,
  refreshFailed,
  reload,
  send,
  reread,
}: {
  readonly section: MatchCenterSelectionSectionDto | null;
  readonly refreshing: boolean;
  readonly refreshFailed: boolean;
  readonly reload: () => Promise<void>;
  readonly send: (
    attempt: Attempt<Intent>,
  ) => Promise<OfficialSelectionCommandResponse | VoidOfficialResultResponse>;
  readonly reread: () => Promise<void>;
}): SelectionRead<Intent> {
  if (!section) return { kind: "loading" };
  if (section.status === "forbidden" || section.status === "not_applicable") {
    return { kind: "forbidden" };
  }
  return {
    kind: "ready",
    view: section.data,
    refreshing,
    refreshFailed,
    refresh: () => {
      void reload();
    },
    submit: async (attempt): Promise<CommandOutcome> => {
      let response: OfficialSelectionCommandResponse | VoidOfficialResultResponse;
      try {
        response = await send(attempt);
      } catch (error) {
        const outcome =
          error instanceof Error
            ? commandOutcomeOf(error)
            : ({ ok: false, failure: "unknown", code: null } as const);
        // The rest of the bracket was already played: reading again cannot make it possible.
        if (!outcome.ok && outcome.code === "scheduling.advancement_not_reversible")
          return { ...outcome, failure: "invalid" };
        if (!outcome.ok && (outcome.failure === "conflict" || outcome.failure === "refused"))
          await reload();
        return outcome;
      }
      await reread();
      return "selection" in response ? selectionSuccess(response) : { ok: true };
    },
  };
}

/**
 * Sends an intent as at most one attempt at a time. The ref closes the gap between a second
 * tap and the render that disables the button; the draft decides the key (SDK `beginAttempt`).
 */
export function useCommandAttempt<Command extends string, Intent>(
  dispatch: (event: LifecycleEvent<Command, Intent>) => void,
) {
  const inFlight = useRef(false);
  return function send(
    submission: Submission<Intent>,
    intent: Intent,
    readVersion: number,
    submit: (attempt: Attempt<Intent>) => Promise<CommandOutcome>,
  ) {
    if (inFlight.current) return;
    const attempt = beginAttempt(submission, intent, readVersion, randomUUID());
    if (!attempt) return;
    inFlight.current = true;
    dispatch({ type: "started", attempt });
    void submit(attempt)
      .catch((): CommandOutcome => ({ ok: false, failure: "unknown", code: null }))
      .then((outcome) => {
        inFlight.current = false;
        dispatch({ type: "settled", outcome });
      });
  };
}

/** The competition's open disputes, for operators; refusals are not retried. */
export function useCompetitionDisputes(organizationId: string, competitionId: string) {
  const generation = useSessionGeneration();
  return useQuery({
    queryKey: mobileQueryKeys.competitionDisputes(generation, organizationId, competitionId),
    queryFn: ({ signal }) =>
      getFutrobClient().results.listCompetitionDisputes(organizationId, competitionId, {
        signal,
      }),
    retry: retryUnlessRefused,
  });
}
