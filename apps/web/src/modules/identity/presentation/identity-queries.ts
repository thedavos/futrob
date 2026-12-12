import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AccountDeletionStatusDto,
  ActorPreferencesDto,
  GetMeBootstrapResponse,
  OnboardingStatusDto,
  PermissionDto,
  SaveOnboardingProgressRequest,
  SidebarLayoutDto,
} from "@futrob/api-contracts";
import { SHELL_PERMISSIONS, normalizeAuthorizationScope } from "@/context/permissions.ts";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { identityBrowserClient } from "./identity-browser-client.ts";

export type SaveOnboardingProgressFn = (
  input: SaveOnboardingProgressRequest,
) => Promise<OnboardingStatusDto>;

/** Shown until the account's preference loads, and if it cannot be loaded. */
export const DEFAULT_SIDEBAR_LAYOUT: SidebarLayoutDto = "navigation";

export interface MeBootstrapScopeInput {
  readonly organizationId?: string;
  readonly competitionId?: string;
  readonly teamId?: string;
  readonly permissions?: readonly PermissionDto[];
}

/**
 * Loads the authenticated shell in one HTTP request (`GET /api/v1/me/bootstrap`) and seeds
 * every individual shell Query cache entry so downstream hooks and invalidations stay in sync
 * without firing redundant fan-out requests (#406).
 */
export function useMeBootstrapQuery(enabled: boolean, scope: MeBootstrapScopeInput = {}) {
  const queryClient = useQueryClient();
  const normalizedScope = normalizeAuthorizationScope(scope);
  return useQuery({
    queryKey: [...queryKeys.identity.bootstrap(), normalizedScope] as const,
    enabled,
    queryFn: async ({ signal }): Promise<GetMeBootstrapResponse> => {
      const deletionKey = queryKeys.identity.accountDeletion();
      const deletionVersion = queryClient.getQueryState(deletionKey)?.dataUpdateCount;
      const data = await browserSdkClient().identity.getBootstrap(
        {
          organizationId: normalizedScope.organizationId,
          competitionId: normalizedScope.competitionId,
          teamId: normalizedScope.teamId,
          permissions:
            normalizedScope.organizationId ||
            normalizedScope.competitionId ||
            normalizedScope.teamId
              ? (scope.permissions ?? SHELL_PERMISSIONS)
              : undefined,
        },
        { signal },
      );
      if (signal.aborted) return data;
      const gate = { queryKey: deletionKey, exact: true };
      const scheduled = data.deletion.deletion.status === "scheduled";
      // A pending gate read must not reopen the app after bootstrap discovers a deletion.
      if (scheduled) {
        await queryClient.cancelQueries(gate);
        if (signal.aborted) return data;
      }
      const current = queryClient.getQueryState<AccountDeletionStatusDto>(deletionKey);
      if (current?.dataUpdateCount === deletionVersion) {
        queryClient.setQueryData(deletionKey, data.deletion);
      } else if (scheduled && current?.data?.deletion.status === "active") {
        // The overlapping active read could predate scheduling or reflect a real
        // cancellation. Only a fresh gate read can distinguish the two.
        void queryClient.invalidateQueries(gate);
      }
      queryClient.setQueryData(queryKeys.identity.onboardingStatus(), data.onboarding);
      queryClient.setQueryData(queryKeys.identity.preferences(), data.preferences);
      queryClient.setQueryData(queryKeys.organizations.mine(), { memberships: data.memberships });
      queryClient.setQueryData(queryKeys.competitions.mine(), {
        competitions: data.accessibleCompetitions,
      });
      queryClient.setQueryData(queryKeys.players.me(), data.player);
      queryClient.setQueryData(queryKeys.players.meTeams(), data.teams);
      for (const group of data.organizationCompetitions) {
        queryClient.setQueryData(
          queryKeys.competitions.byOrganizationSelector(group.organizationId),
          { competitions: group.competitions },
        );
      }
      if (data.initialAccess) {
        queryClient.setQueryData(
          queryKeys.authorization.effectiveAccess(
            normalizeAuthorizationScope(data.initialAccess.scope),
            SHELL_PERMISSIONS,
          ),
          data.initialAccess,
        );
      }
      return data;
    },
  });
}

export function useActorPreferencesQuery() {
  return useQuery({
    queryKey: queryKeys.identity.preferences(),
    queryFn: () => identityBrowserClient.getActorPreferences(),
  });
}

export function useSaveActorPreferencesMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: ActorPreferencesDto) => identityBrowserClient.saveActorPreferences(input),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.identity.preferences(), data);
    },
  });
}

export function useOnboardingStatusQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.identity.onboardingStatus(),
    queryFn: () => identityBrowserClient.getOnboardingStatus(),
    enabled,
  });
}

/** Puts the route-loaded status in the Query cache without a raw effect. */
export function useSeededOnboardingStatus(initialStatus: OnboardingStatusDto) {
  return useQuery({
    queryKey: queryKeys.identity.onboardingStatus(),
    queryFn: () => identityBrowserClient.getOnboardingStatus(),
    initialData: initialStatus,
    staleTime: Infinity,
  });
}

export function useSaveOnboardingProgressMutation(
  saveFn: SaveOnboardingProgressFn = (input) => identityBrowserClient.saveOnboardingProgress(input),
) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: [...queryKeys.identity.onboardingStatus(), "save"] as const,
    mutationFn: saveFn,
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.identity.onboardingStatus() });
      const previous = queryClient.getQueryData<OnboardingStatusDto>(
        queryKeys.identity.onboardingStatus(),
      );
      const optimistic: OnboardingStatusDto = {
        completed: previous?.completed ?? false,
        completedAt: previous?.completedAt ?? null,
        version: previous?.version ?? null,
        path: input.path,
        currentStep: input.currentStep,
      };
      queryClient.setQueryData(queryKeys.identity.onboardingStatus(), optimistic);
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.identity.onboardingStatus(), context.previous);
      }
    },
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.identity.onboardingStatus(), data);
    },
  });
}
