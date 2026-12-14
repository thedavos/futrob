import { useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import type {
  EncounterViewDto,
  GetMatchCenterResponse,
  OfficialSelectionCommandResponse,
} from "@futrob/api-contracts";
import { RESULT_PERMISSION } from "@futrob/results";
import { allowedPermissionSet, getEffectiveAccess } from "@/context/permissions.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { officialSelectionBrowserClient } from "./official-selection-browser-client.ts";
import { useSelectionRead } from "./official-selection-queries.ts";
import type { Attempt } from "./selection-draft.ts";
import { RESPONSES, teamCommandsFor, type TeamIntent } from "./team-selection-draft.ts";
import type { TeamSelectionState, TeamSide } from "./team-selection-section.tsx";

const SIDES: readonly TeamSide[] = ["home", "away"];
const SPEAKS_FOR_TEAM = [RESULT_PERMISSION.officialSelectionPropose];

/**
 * The Team panel for the signed-in actor. Which side the actor speaks for comes from
 * server capabilities scoped to each Team of the Encounter; the selection read and
 * every command still pass the server's representation check.
 */
export function useTeamSelection({
  encounter,
  encounterId,
  organizationId,
  preloaded,
  preloadedRefreshing = false,
  preloadedRefreshFailed = false,
  onPreloadedRefresh,
}: {
  /** Undefined until the Encounter is known to belong to the route's competition. */
  readonly encounter: EncounterViewDto | undefined;
  readonly encounterId: string;
  readonly organizationId: string;
  readonly preloaded?: {
    readonly access: GetMatchCenterResponse["access"];
    readonly selections: GetMatchCenterResponse["teamSelections"];
  };
  readonly preloadedRefreshing?: boolean;
  readonly preloadedRefreshFailed?: boolean;
  readonly onPreloadedRefresh?: () => Promise<void>;
}): TeamSelectionState {
  const [chosen, setChosen] = useState<TeamSide | null>(null);
  const useStandalone = preloaded === undefined;
  const access = useQueries({
    queries: (encounter && useStandalone ? SIDES : []).map((side) => {
      const scope = {
        organizationId,
        competitionId: encounter?.competition.id,
        teamId: encounter?.[side].teamId,
        encounterId,
      };
      return {
        queryKey: queryKeys.authorization.effectiveAccess(scope, SPEAKS_FOR_TEAM),
        queryFn: () => getEffectiveAccess(scope, SPEAKS_FOR_TEAM),
        staleTime: 30_000,
      };
    }),
  });
  const sides = useStandalone
    ? SIDES.filter((_, index) => {
        const answer = access[index];
        return answer?.isSuccess && allowedPermissionSet(answer.data).has(SPEAKS_FOR_TEAM[0]!);
      })
    : SIDES.filter((s) =>
        s === "home" ? preloaded.access.homeCanPropose : preloaded.access.awayCanPropose,
      );
  const side = chosen && sides.includes(chosen) ? chosen : (sides[0] ?? null);
  const actingTeamId = encounter && side ? encounter[side].teamId : "";

  const read = useSelectionRead<TeamIntent>({
    enabled: actingTeamId !== "",
    preloaded: !useStandalone && side ? preloaded.selections[side] : undefined,
    preloadedRefreshing,
    preloadedRefreshFailed,
    onPreloadedRefresh,
    queryKey: queryKeys.encounters.officialSelection(organizationId, encounterId, actingTeamId),
    read: (signal) =>
      officialSelectionBrowserClient().getTeamOfficialSelection(
        organizationId,
        encounterId,
        { actingTeamId },
        { signal },
      ),
    send: (attempt) => sendCommand(organizationId, encounterId, actingTeamId, attempt),
  });

  // The composite read checks representation and propose. Answering the rival
  // requires a separate permission which may be denied by an encounter grant.
  const needsResponse =
    read.kind === "ready" &&
    teamCommandsFor(read.view, actingTeamId).some((command) => RESPONSES.includes(command));
  const scope = {
    organizationId,
    competitionId: encounter?.competition.id,
    teamId: actingTeamId,
    encounterId,
  };
  const resolve = RESULT_PERMISSION.officialSelectionResolve;
  const response = useQuery({
    queryKey: queryKeys.authorization.effectiveAccess(scope, [resolve]),
    queryFn: () => getEffectiveAccess(scope, [resolve]),
    enabled: needsResponse,
    staleTime: 0,
    retry: false,
  });
  const settled = !useStandalone || access.every((answer) => answer.isSuccess || answer.isError);
  if (!settled || !side || !actingTeamId) return { kind: "hidden" };
  if (!needsResponse || read.kind !== "ready") {
    return { kind: "visible", acting: { side, sides, choose: setChosen }, read };
  }
  const canRespond =
    response.isSuccess && !response.isFetching && allowedPermissionSet(response.data).has(resolve);
  return {
    kind: "visible",
    acting: { side, sides, choose: setChosen },
    responseAccess: response.isError
      ? "error"
      : response.isFetching || response.isPending
        ? "checking"
        : canRespond
          ? "allowed"
          : "denied",
    read: {
      ...read,
      refresh: () => {
        read.refresh();
        void response.refetch();
      },
      view: canRespond
        ? read.view
        : {
            ...read.view,
            allowedActions: read.view.allowedActions.filter(
              (action) => !RESPONSES.some((command) => command === action),
            ),
          },
    },
  };
}

function sendCommand(
  organizationId: string,
  encounterId: string,
  actingTeamId: string,
  { intent, expectedVersion, commandKey }: Attempt<TeamIntent>,
): Promise<OfficialSelectionCommandResponse> {
  const results = officialSelectionBrowserClient();
  const base = { actingTeamId, expectedVersion, commandKey };
  switch (intent.kind) {
    case "propose":
      return results.proposeOfficialSelection(organizationId, encounterId, {
        ...base,
        selections: [...intent.selections],
      });
    case "confirm":
      return results.confirmOfficialSelection(organizationId, encounterId, intent.proposalId, base);
    case "reject":
      return results.rejectOfficialSelection(organizationId, encounterId, intent.proposalId, {
        ...base,
        reason: intent.reason,
      });
    case "propose_alternative":
      return results.proposeAlternativeOfficialSelection(
        organizationId,
        encounterId,
        intent.proposalId,
        { ...base, selections: [...intent.selections], reason: intent.reason },
      );
    case "open_dispute":
      return results.openMatchDispute(organizationId, encounterId, {
        ...base,
        reason: intent.reason,
      });
    default: {
      const exhaustive: never = intent;
      return exhaustive;
    }
  }
}
