import { queryOptions, type QueryClient } from "@tanstack/react-query";
import type { GetMyTeamsResponse } from "@futrob/api-contracts";
import {
  SHELL_PERMISSIONS,
  getEffectiveAccess,
  normalizeAuthorizationScope,
} from "@/context/permissions.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { teamIdForCompetition } from "./team-scope.ts";
import { WORKSPACE_SELECTION_KIND, type WorkspaceSelection } from "./workspace-selection.ts";
import type { WorkspaceSelectorModel } from "./workspace-selector-model.ts";

export type WorkspaceAuthorizationScope = {
  readonly organizationId?: string;
  readonly competitionId?: string;
  readonly teamId?: string;
};

export function workspaceAuthorizationScope(
  selection: WorkspaceSelection,
  teams: GetMyTeamsResponse | undefined,
): WorkspaceAuthorizationScope {
  if (selection.kind === WORKSPACE_SELECTION_KIND.organization) {
    return { organizationId: selection.organizationId };
  }
  if (selection.kind === WORKSPACE_SELECTION_KIND.competition) {
    const scope = {
      organizationId: selection.organizationId ?? undefined,
      competitionId: selection.competitionId,
    };
    const teamId = teamIdForCompetition(selection.competitionId, teams);
    return teamId ? { ...scope, teamId } : scope;
  }
  return {};
}

/** Freshness window shared by per-scope shell access queries and palette batch warming. */
export const WORKSPACE_ACCESS_STALE_TIME_MS = 30_000;

/** Shared by the shell query and the selector prefetch so both hit the same cache entry. */
export function workspaceAccessQueryOptions(scope: WorkspaceAuthorizationScope) {
  const normalizedScope = normalizeAuthorizationScope(scope);
  return queryOptions({
    queryKey: queryKeys.authorization.effectiveAccess(normalizedScope, SHELL_PERMISSIONS),
    queryFn: ({ signal }) => getEffectiveAccess(normalizedScope, SHELL_PERMISSIONS, { signal }),
    staleTime: WORKSPACE_ACCESS_STALE_TIME_MS,
  });
}

/**
 * Marks the chosen workspace's access entry stale so entering it refetches even when the
 * selector prefetch is still fresh; the prefetched value renders until the new read lands.
 */
export function revalidateWorkspaceAccess(
  queryClient: QueryClient,
  selection: WorkspaceSelection,
  teams: GetMyTeamsResponse | undefined,
): Promise<void> {
  if (selection.kind === WORKSPACE_SELECTION_KIND.personal) return Promise.resolve();
  return queryClient.invalidateQueries({
    queryKey: workspaceAccessQueryOptions(workspaceAuthorizationScope(selection, teams)).queryKey,
    exact: true,
  });
}

/** Workspaces reachable from the selector whose nav depends on server-resolved permissions. */
export function prefetchableWorkspaceSelections(
  model: WorkspaceSelectorModel,
): readonly WorkspaceSelection[] {
  return [
    ...model.competitions.map((competition): WorkspaceSelection => ({
      kind: WORKSPACE_SELECTION_KIND.competition,
      competitionId: competition.competitionId,
      organizationId: competition.organizationId,
    })),
    ...model.organizations.map((organization): WorkspaceSelection => ({
      kind: WORKSPACE_SELECTION_KIND.organization,
      organizationId: organization.organizationId,
    })),
  ];
}
