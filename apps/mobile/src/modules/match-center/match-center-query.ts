import { useState } from "react";
import { queryOptions, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { GetMatchCenterResponse, ListManualCandidatesResponse } from "@futrob/api-contracts";
import { useActiveScreen } from "@/modules/query/use-active-screen";
import {
  FutrobApiError,
  isSelectionRefusal,
  isTeamResponse,
  readAuthorizedMatchCenter,
  teamCommandsFor,
} from "@futrob/sdk";
import { getFutrobClient } from "@/modules/api/futrob-client";
import { allowedPermissionSet, MOBILE_PERMISSION } from "@/modules/authorization/permissions";
import { getSessionGeneration, type SessionGeneration } from "@/modules/identity/session-store";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";

export type MatchScope = {
  readonly organizationId: string;
  readonly competitionId: string;
  readonly encounterId: string;
};
type Header = { home: string; away: string };
const INTENT_MS = 5000;

/**
 * A confirmed access refusal (401/403/404) is stored as the query's resolved value (ADR-0012),
 * overwriting any prior cached dossier so a subsequent transient 503 can never resurrect it.
 */
export type MatchCenterQueryValue =
  | {
      readonly kind: "ok";
      readonly data: GetMatchCenterResponse;
      /** Typed-in results of a `manual` competition; null when results come from EA. */
      readonly manual: ManualRead | null;
    }
  | { readonly kind: "refused" };

export type ManualRead =
  | { readonly status: "ready"; readonly data: ListManualCandidatesResponse }
  | { readonly status: "forbidden" }
  | { readonly status: "unavailable" };

function intentOptions(generation: SessionGeneration, scope: MatchScope) {
  const { organizationId, competitionId, encounterId } = scope;
  return queryOptions({
    queryKey: [
      ...mobileQueryKeys.matchCenter(generation, organizationId, competitionId, encounterId),
      "intent",
    ] as const,
    queryFn: ({ signal }) =>
      getFutrobClient().encounters.getMatchCenter(organizationId, encounterId, { signal }),
    staleTime: INTENT_MS,
    gcTime: INTENT_MS,
    retry: false,
  });
}

async function fetchMatchCenterQueryValue(
  scope: MatchScope,
  signal: AbortSignal,
  client: QueryClient,
): Promise<MatchCenterQueryValue> {
  const sdk = getFutrobClient();
  const intent = intentOptions(getSessionGeneration(), scope);
  try {
    const preload = client.getQueryState(intent.queryKey)
      ? await client
          .fetchQuery(intent)
          .finally(() => client.removeQueries({ queryKey: intent.queryKey, exact: true }))
      : undefined;
    const data = await readAuthorizedMatchCenter(sdk, scope, signal, preload);
    if (data === "forbidden" || data === "not_found") return { kind: "refused" };
    return { kind: "ok", data, manual: await readManualCandidates(scope, data, signal) };
  } catch (error) {
    if (error instanceof Error && isSelectionRefusal(error)) return { kind: "refused" };
    throw error;
  }
}

/**
 * Read with the dossier, never on its own, so the scores a proposal names are always as fresh as
 * the proposal. A failure here degrades only the evidence, like the candidates section does.
 */
async function readManualCandidates(
  { organizationId, encounterId }: MatchScope,
  { resultSource, access }: GetMatchCenterResponse,
  signal: AbortSignal,
): Promise<ManualRead | null> {
  if (resultSource !== "manual") return null;
  if (!access.homeCanPropose && !access.awayCanPropose && !access.canApproveResults)
    return { status: "forbidden" };
  try {
    const data = await getFutrobClient().encounters.listManualCandidates(
      organizationId,
      encounterId,
      { signal },
    );
    return { status: "ready", data };
  } catch (error) {
    if (signal.aborted) throw error;
    if (error instanceof FutrobApiError) {
      if (error.status === 401) throw error;
      if (error.status === 403) return { status: "forbidden" };
    }
    return { status: "unavailable" };
  }
}

export function usePreloadMatchCenter() {
  const client = useQueryClient();
  const generation = useSessionGeneration();
  return (scope: MatchScope, header?: Header) => {
    if (generation !== getSessionGeneration()) return;
    const request = intentOptions(generation, scope);
    if (header)
      client.setQueryData(
        [
          ...mobileQueryKeys.matchCenter(
            generation,
            scope.organizationId,
            scope.competitionId,
            scope.encounterId,
          ),
          "header",
        ],
        header,
      );
    void client.prefetchQuery(request);
  };
}

/** A retained team calendar and the competition fixture cache the same match separately. */
export function useRefreshEncounterReads({ organizationId, competitionId }: MatchScope) {
  const client = useQueryClient();
  const generation = useSessionGeneration();
  return async (change: "result" | "schedule") => {
    const resources = ["encounters", "fixture"];
    if (change === "result") resources.push("standings");
    await Promise.all([
      client.invalidateQueries({ queryKey: mobileQueryKeys.encounters(generation) }),
      client.invalidateQueries({ queryKey: mobileQueryKeys.playerHomeAll(generation) }),
      ...resources.map((resource) =>
        client.invalidateQueries({
          queryKey: mobileQueryKeys.competitionRead(
            generation,
            organizationId,
            competitionId,
            resource,
          ),
        }),
      ),
    ]);
  };
}

export function useMatchDetail(scope: MatchScope) {
  const client = useQueryClient();
  const generation = useSessionGeneration();
  const active = useActiveScreen();
  const queryKey = mobileQueryKeys.matchCenter(
    generation,
    scope.organizationId,
    scope.competitionId,
    scope.encounterId,
  );
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => fetchMatchCenterQueryValue(scope, signal, client),
    enabled: active,
    staleTime: 0,
    structuralSharing: false,
    retry: false,
  });
  // A regular visit must never flash a previously authorized dossier, even on a failed reload.
  const [previous] = useState(() => query.data);
  const refused = query.data?.kind === "refused";
  const read = query.data !== previous && query.data?.kind === "ok" ? query.data : undefined;
  const summary = client
    .getQueryCache()
    .find<Header>({ queryKey: [...queryKey, "header"], exact: true });
  const header =
    !refused && summary && !summary.isStaleByTime(INTENT_MS) ? summary.state.data : undefined;
  return {
    query,
    refused,
    matchCenter: read?.data,
    manual: read?.manual ?? null,
    header,
    active,
  };
}

/** A captain may read one Encounter without being able to read the competition fixture. */
export function useFixtureFallbackAccess(
  { organizationId, competitionId }: MatchScope,
  enabled: boolean,
) {
  const generation = useSessionGeneration();
  const scope = { organizationId, competitionId };
  const permission = MOBILE_PERMISSION.encountersRead;
  const grant = useQuery({
    queryKey: [...mobileQueryKeys.contextAccess(generation, scope), permission],
    enabled,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const access = await getFutrobClient().authorization.getEffectiveAccess(scope, [permission], {
        signal,
      });
      return allowedPermissionSet(access).has(permission);
    },
  });
  return enabled && grant.isSuccess && grant.fetchStatus === "idle" && grant.data;
}

/** The composite grants representation. Answering a rival requires a separate scoped grant. */
export function useResolvePermission(
  scope: MatchScope,
  teamId: string,
  section: GetMatchCenterResponse["teamSelections"]["home"] | null,
  readAt: number,
) {
  const generation = useSessionGeneration();
  const permission = MOBILE_PERMISSION.encountersOfficialSelectionResolve;
  const required =
    section?.status === "ready" && teamCommandsFor(section.data, teamId).some(isTeamResponse);
  const grant = useQuery({
    queryKey: [
      ...mobileQueryKeys.matchCenter(
        generation,
        scope.organizationId,
        scope.competitionId,
        scope.encounterId,
      ),
      teamId,
      permission,
      readAt,
    ],
    enabled: required,
    retry: false,
    staleTime: 0,
    gcTime: 0,
    queryFn: async ({ signal }) =>
      allowedPermissionSet(
        await getFutrobClient().authorization.getEffectiveAccess(
          { ...scope, teamId },
          [permission],
          { signal },
        ),
      ).has(permission),
  });
  if (!required || (grant.isSuccess && grant.fetchStatus === "idle" && grant.data))
    return { section, status: "ready" } as const;
  return {
    status:
      grant.fetchStatus !== "idle" || grant.isPending
        ? "checking"
        : grant.isError
          ? "failed"
          : "denied",
    section: {
      ...section,
      data: {
        ...section.data,
        allowedActions: section.data.allowedActions.filter((action) => !isTeamResponse(action)),
      },
    },
  } as const;
}
