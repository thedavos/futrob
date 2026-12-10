import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  EncounterViewDto,
  GetMatchCenterResponse,
  ListEncounterCandidatesResponse,
  MatchCenterSelectionSectionDto,
  OfficialSelectionCommandResponse,
} from "@futrob/api-contracts";
import {
  beginAttempt,
  commandOutcomeOf,
  isSelectionRefusal,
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
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";

export type TeamSide = "home" | "away";

export type EncounterState =
  | { readonly kind: "loading" }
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
      readonly updatedAt: number;
      readonly refreshing: boolean;
      readonly refreshFailed: boolean;
      readonly refresh: () => void;
    };

/** `hidden` covers both «not a representative» and «not known yet»: nothing renders. */
export type TeamPanelState =
  | { readonly kind: "hidden" }
  | {
      readonly kind: "visible";
      readonly side: TeamSide;
      /** Sides the actor's server capabilities say it speaks for. */
      readonly sides: readonly TeamSide[];
      readonly choose: (side: TeamSide) => void;
      readonly read: SelectionRead<TeamIntent>;
    };

export type ReviewPanelState =
  | { readonly kind: "hidden" }
  | { readonly kind: "visible"; readonly read: SelectionRead<OperatorIntent> };

export interface MatchCenter {
  readonly encounter: EncounterState;
  readonly candidates: CandidatesState;
  readonly team: TeamPanelState;
  readonly review: ReviewPanelState;
}

const SIDES: readonly TeamSide[] = ["home", "away"];

/**
 * 403 and 404 are refusals, never retried or shown as «no data». A 401 ends the session in the
 * transport (`getFutrobClient`), and only when the rejected bearer is still the stored one.
 */
const retryUnlessRefused = (attempt: number, error: Error) =>
  !isSelectionRefusal(error) && attempt < 2;

/**
 * A confirmed access refusal (401/403/404) is stored as the query's resolved value (ADR-0012),
 * overwriting any prior cached dossier so a subsequent transient 503 can never resurrect it.
 */
export type MatchCenterQueryValue =
  | { readonly kind: "ok"; readonly data: GetMatchCenterResponse }
  | { readonly kind: "refused" };

export async function fetchMatchCenterQueryValue(
  organizationId: string,
  encounterId: string,
  signal: AbortSignal | undefined,
): Promise<MatchCenterQueryValue> {
  try {
    const data = await getFutrobClient().encounters.getMatchCenter(organizationId, encounterId, {
      signal,
    });
    return { kind: "ok", data };
  } catch (error) {
    if (error instanceof Error && isSelectionRefusal(error)) {
      return { kind: "refused" };
    }
    throw error;
  }
}

/**
 * The Match Center of one Encounter loaded in one composite request (`GET /match-center`, #406):
 * encounter view, candidates, batched section/team/operator capabilities and official selection
 * dossiers return together while every mutation still re-authorizes on the server.
 */
export function useMatchCenter({
  organizationId,
  competitionId,
  encounterId,
}: {
  readonly organizationId: string;
  readonly competitionId: string;
  readonly encounterId: string;
}): MatchCenter {
  const generation = useSessionGeneration();
  const queryClient = useQueryClient();
  const [chosenSide, setChosenSide] = useState<TeamSide | null>(null);

  const matchCenterKey = mobileQueryKeys.matchCenter(generation, organizationId, encounterId);
  const matchCenterQuery = useQuery<MatchCenterQueryValue>({
    queryKey: matchCenterKey,
    queryFn: ({ signal }) => fetchMatchCenterQueryValue(organizationId, encounterId, signal),
    retry: retryUnlessRefused,
  });

  const refused = matchCenterQuery.data?.kind === "refused";
  const matchCenter = matchCenterQuery.data?.kind === "ok" ? matchCenterQuery.data.data : undefined;
  const view = matchCenter?.encounter;
  const belongsHere = view?.competition.id === competitionId;

  const sides: readonly TeamSide[] =
    belongsHere && matchCenter
      ? SIDES.filter((side) =>
          side === "home" ? matchCenter.access.homeCanPropose : matchCenter.access.awayCanPropose,
        )
      : [];
  const side = chosenSide && sides.includes(chosenSide) ? chosenSide : (sides[0] ?? null);
  const actingTeamId = belongsHere && view && side ? view[side].teamId : "";
  const operates = belongsHere && matchCenter?.access.canApproveResults === true;

  const reread = async (): Promise<void> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: mobileQueryKeys.encounters(generation) }),
      queryClient.invalidateQueries({ queryKey: mobileQueryKeys.playerHomeAll(generation) }),
    ]);
  };
  const reloadMatchCenter = async () => {
    await matchCenterQuery.refetch();
  };
  const results = () => getFutrobClient().results;

  const teamSection = belongsHere && matchCenter && side ? matchCenter.teamSelections[side] : null;
  const teamRead = buildSelectionRead<TeamIntent>({
    section: teamSection,
    refreshing: matchCenterQuery.isFetching,
    refreshFailed: matchCenterQuery.isRefetchError,
    reload: reloadMatchCenter,
    reread,
    send: ({ intent, expectedVersion, commandKey }) => {
      const base = { actingTeamId, expectedVersion, commandKey };
      switch (intent.kind) {
        case "propose":
          return results().proposeOfficialSelection(organizationId, encounterId, {
            ...base,
            selections: [...intent.selections],
          });
        case "confirm":
          return results().confirmOfficialSelection(
            organizationId,
            encounterId,
            intent.proposalId,
            base,
          );
        case "reject":
          return results().rejectOfficialSelection(organizationId, encounterId, intent.proposalId, {
            ...base,
            reason: intent.reason,
          });
        case "propose_alternative":
          return results().proposeAlternativeOfficialSelection(
            organizationId,
            encounterId,
            intent.proposalId,
            { ...base, selections: [...intent.selections], reason: intent.reason },
          );
        case "open_dispute":
          return results().openMatchDispute(organizationId, encounterId, {
            ...base,
            reason: intent.reason,
          });
        default: {
          const exhaustive: never = intent;
          return exhaustive;
        }
      }
    },
  });

  const reviewRead = buildSelectionRead<OperatorIntent>({
    section: belongsHere && matchCenter ? matchCenter.operatorSelection : null,
    refreshing: matchCenterQuery.isFetching,
    refreshFailed: matchCenterQuery.isRefetchError,
    reload: reloadMatchCenter,
    reread,
    send: ({ intent, expectedVersion, commandKey }) => {
      const base = { expectedVersion, commandKey, reason: intent.reason };
      switch (intent.kind) {
        case "review_dispute":
          return results().reviewMatchDispute(organizationId, encounterId, base);
        case "approve_proposal":
          return results().resolveMatchDispute(organizationId, encounterId, {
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
          return results().resolveMatchDispute(organizationId, encounterId, {
            ...base,
            decision: { type: "return_to_selection" },
          });
        default: {
          const exhaustive: never = intent;
          return exhaustive;
        }
      }
    },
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
    if (!view) return { kind: "loading" };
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
      updatedAt: matchCenterQuery.dataUpdatedAt,
      refreshing: matchCenterQuery.isFetching,
      refreshFailed: matchCenterQuery.isRefetchError,
      refresh: () => void matchCenterQuery.refetch(),
    };
  })();

  const team: TeamPanelState =
    side && actingTeamId
      ? { kind: "visible", side, sides, choose: setChosenSide, read: teamRead }
      : { kind: "hidden" };
  const review: ReviewPanelState = operates
    ? { kind: "visible", read: reviewRead }
    : { kind: "hidden" };

  return { encounter, candidates, team, review };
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
  readonly send: (attempt: Attempt<Intent>) => Promise<OfficialSelectionCommandResponse>;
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
      try {
        await send(attempt);
      } catch (error) {
        const outcome =
          error instanceof Error
            ? commandOutcomeOf(error)
            : ({ ok: false, failure: "unknown", code: null } as const);
        if (!outcome.ok && outcome.failure === "conflict") await reload();
        return outcome;
      }
      await reread();
      return { ok: true };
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
