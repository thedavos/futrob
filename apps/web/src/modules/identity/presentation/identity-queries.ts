import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type {
  ActorPreferencesDto,
  GetMeBootstrapResponse,
  OnboardingStatusDto,
  PermissionDto,
  SaveOnboardingProgressRequest,
  SidebarLayoutDto,
} from "@futrob/api-contracts";
import { SHELL_PERMISSIONS, normalizeAuthorizationScope } from "@/context/permissions.ts";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { readIdentityEpoch } from "@/shared/presentation/query/identity-change.ts";
import {
  beginOptimisticQueryPatch,
  identityCacheGeneration,
} from "@/shared/presentation/query/patch-query-data.ts";
import { SEMI_STATIC_STALE_TIME_MS } from "@/shared/presentation/query/create-query-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { seedUnchangedQueries } from "@/shared/presentation/query/seed-query-data.ts";
import { reconcileDeletionRead } from "./account/account-queries.ts";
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
    // Loads the shell once. Coming back to the tab re-reads the queries seeded below, each on
    // its own window (ADR-0037 §5); asking for the bootstrap too would read the same data twice.
    // An invalidated, reset or failed bootstrap still loads again.
    staleTime: Infinity,
    queryFn: async ({ signal }): Promise<GetMeBootstrapResponse> => {
      const deletionKey = queryKeys.identity.accountDeletion();
      const seed = seedUnchangedQueries(queryClient);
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
      await reconcileDeletionRead(queryClient, data.deletion, deletionVersion, signal);
      if (signal.aborted) return data;
      seed(queryKeys.identity.onboardingStatus(), data.onboarding);
      seed(queryKeys.identity.preferences(), data.preferences);
      seed(queryKeys.organizations.mine(), { memberships: data.memberships });
      seed(queryKeys.competitions.mine(), {
        competitions: data.accessibleCompetitions,
      });
      // Only `/players/me` looks up a missing crest, so this answer must not count as that read.
      const missingCrest = data.player.externalClubs.some((club) => !club.imageUrl);
      seed(
        queryKeys.players.me(),
        data.player,
        missingCrest
          ? { updatedAt: queryClient.getQueryState(queryKeys.players.me())?.dataUpdatedAt ?? 0 }
          : undefined,
      );
      seed(queryKeys.players.meTeams(), data.teams);
      for (const group of data.organizationCompetitions) {
        seed(queryKeys.competitions.byOrganizationSelector(group.organizationId), {
          competitions: group.competitions,
        });
      }
      if (data.initialAccess) {
        seed(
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
    staleTime: SEMI_STATIC_STALE_TIME_MS,
  });
}

interface QueuedIdentitySnapshot {
  readonly generation: number;
  readonly epoch: string | null;
}

const actorPreferenceWriteSnapshots = new WeakMap<QueryClient, QueuedIdentitySnapshot[]>();

function enqueueActorPreferenceSnapshot(queryClient: QueryClient): void {
  const queue = actorPreferenceWriteSnapshots.get(queryClient) ?? [];
  queue.push({
    generation: identityCacheGeneration(queryClient),
    epoch: readIdentityEpoch()?.epoch ?? null,
  });
  actorPreferenceWriteSnapshots.set(queryClient, queue);
}

function dequeueActorPreferenceSnapshot(
  queryClient: QueryClient,
): QueuedIdentitySnapshot | undefined {
  return actorPreferenceWriteSnapshots.get(queryClient)?.shift();
}

function identityChangedSinceQueue(
  queryClient: QueryClient,
  queued: QueuedIdentitySnapshot | undefined,
): boolean {
  if (!queued) return false;
  if (queued.generation !== identityCacheGeneration(queryClient)) return true;
  const current = readIdentityEpoch();
  if (!current) return false;
  return current.pending || current.epoch !== queued.epoch;
}

export function useSaveActorPreferencesMutation() {
  const queryClient = useQueryClient();
  const preferencesKey = queryKeys.identity.preferences();

  return useMutation({
    scope: { id: "identity.actor-preferences" },
    mutationKey: [...preferencesKey, "write"] as const,
    mutationFn: (input: ActorPreferencesDto) => {
      const queued = dequeueActorPreferenceSnapshot(queryClient);
      if (identityChangedSinceQueue(queryClient, queued)) {
        return Promise.reject(new Error("identity.session_changed"));
      }
      return identityBrowserClient.saveActorPreferences(input);
    },
    onMutate: (input) => {
      enqueueActorPreferenceSnapshot(queryClient);
      return beginOptimisticQueryPatch<ActorPreferencesDto>(
        queryClient,
        preferencesKey,
        (current) => ({
          ...current,
          sidebarLayout: input.sidebarLayout,
        }),
      );
    },
    onError: (_error, _input, context) => {
      context?.rollback();
    },
    onSuccess: (data, _input, context) => {
      if (context) {
        context.commit(data);
      } else {
        queryClient.setQueryData(preferencesKey, data);
      }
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
