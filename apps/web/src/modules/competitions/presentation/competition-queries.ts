import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import type {
  CompetitionDraftDto,
  CompetitionExploreListingDto,
  CompetitionParticipantInput,
  CreateCompetitionDraftRequest,
  ListCompetitionParticipantsResponse,
  UpdateCompetitionDraftRequest,
} from "@futrob/api-contracts";
import type { CoverSelection } from "@/modules/competitions/presentation/competition-profile-fields-value.ts";
import { invalidateOrganizationCompetitions } from "@/modules/competitions/presentation/organization-competitions-cache.ts";
import { beginOptimisticQueryPatch } from "@/shared/presentation/query/patch-query-data.ts";
import { SEMI_STATIC_STALE_TIME_MS } from "@/shared/presentation/query/create-query-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { readKeepingRefusal, refusalLabel } from "@/shared/presentation/query/stored-refusal.ts";
import { applyDraftMetadataPatch } from "./competition-draft-patch.ts";
import {
  createCompetitionDraft,
  getCompetitionDraft,
  listMyAccessibleCompetitions,
  listOrganizationCompetitions,
  updateCompetitionDraft,
  listCompetitionParticipants,
  listOrganizationTeams,
  addCompetitionParticipant,
  removeCompetitionParticipant,
  publishCompetition,
  setCompetitionRegistration,
  runCompetitionLifecycleCommand,
  type CompetitionLifecycleCommand,
  uploadCompetitionCover,
  updateCompetitionCover,
  updateCompetitionExploreListing,
  CompetitionsClientError,
} from "./competitions-browser-client.ts";

export {
  useApplyToCompetitionMutation,
  useExploreCompetitionQuery,
  useExploreCompetitionsInfiniteQuery,
  useMyCompetitionApplicationQuery,
  useOpenCompetitionsQuery,
} from "./competition-explore-queries.ts";

export function useMyAccessibleCompetitionsQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.competitions.mine(),
    queryFn: ({ signal }) => listMyAccessibleCompetitions({ signal }),
    enabled,
  });
}

export function useOrganizationCompetitionsQuery(
  organizationId: string,
  options?: { readonly include?: "participants"; readonly enabled?: boolean },
) {
  const queryClient = useQueryClient();
  const include = options?.include;
  const enabled = (options?.enabled ?? true) && organizationId.length > 0;
  const baseKey = queryKeys.competitions.byOrganization(organizationId);
  return useQuery({
    queryKey: include ? ([...baseKey, include] as const) : baseKey,
    queryFn: async ({ signal }) => {
      const selectorKey = queryKeys.competitions.byOrganizationSelector(organizationId);
      const selectorUpdatedAt = queryClient.getQueryState(selectorKey)?.dataUpdatedAt;
      const data = await listOrganizationCompetitions(organizationId, {
        include,
        signal,
      });
      // The enriched list is a superset of the shell selector's portfolio: refresh it too so
      // the selector does not repeat the same request (see `invalidateOrganizationCompetitions`),
      // unless this read was cancelled or the selector got newer data while it was in flight.
      if (
        !include &&
        !signal.aborted &&
        queryClient.getQueryState(selectorKey)?.dataUpdatedAt === selectorUpdatedAt
      ) {
        queryClient.setQueryData(selectorKey, data);
      }
      return data;
    },
    enabled,
  });
}

export function useCompetitionParticipantsQuery(
  organizationId: string,
  competitionId: string,
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.competitions.participants(organizationId, competitionId),
    queryFn: ({ signal }) => listCompetitionParticipants(organizationId, competitionId, { signal }),
    enabled,
  });
}

export function useOrganizationTeamsQuery(organizationId: string, enabled = true) {
  return useQuery({
    queryKey: queryKeys.competitions.teams(organizationId),
    queryFn: ({ signal }) => listOrganizationTeams(organizationId, { signal }),
    enabled: enabled && organizationId.length > 0,
  });
}

/**
 * Commands that rewrite the stored draft share one scope, so they reach the server in the order
 * the organizer sent them: a background save always lands before a later publish or cover change.
 */
function draftScope(organizationId: string, competitionId: string) {
  return { id: `competition-draft:${organizationId}:${competitionId}` };
}

/** The catalog stays fresh for minutes: whatever this actor changes on its cards marks it stale. */
function invalidateExploreCatalog(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: [...queryKeys.competitions.all, "explore"] });
}

export function useUpdateCompetitionDraftMutation(organizationId: string, competitionId: string) {
  const queryClient = useQueryClient();
  const queryKey = queryKeys.competitions.draft(organizationId, competitionId);
  return useMutation({
    scope: draftScope(organizationId, competitionId),
    mutationFn: (input: UpdateCompetitionDraftRequest) =>
      updateCompetitionDraft(organizationId, competitionId, input),
    onMutate: (input) => {
      const snapshot = queryClient.getQueryData<CompetitionDraftDto>(queryKey);
      return beginOptimisticQueryPatch<CompetitionDraftDto>(queryClient, queryKey, (current) =>
        applyDraftMetadataPatch(current, snapshot, input),
      );
    },
    onError: (_error, _input, context) => {
      context?.rollback();
    },
    onSuccess: async (draft, _input, context) => {
      // A read that started before this save would land later with the older draft. Only this
      // key: the rules view nests under it and keeps its own read.
      await queryClient.cancelQueries({ queryKey, exact: true });
      if (context) {
        context.commit(draft);
      } else {
        queryClient.setQueryData(queryKey, draft);
      }
      // The rules view stays fresh for minutes, so the saved draft has to mark it stale.
      void queryClient.invalidateQueries({
        queryKey: queryKeys.competitions.rules(organizationId, competitionId),
      });
      void invalidateExploreCatalog(queryClient);
    },
  });
}

export function useAddCompetitionParticipantMutation(
  organizationId: string,
  competitionId: string,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CompetitionParticipantInput) =>
      addCompetitionParticipant(organizationId, competitionId, input),
    onSuccess: async (entry) => {
      const participantsKey = queryKeys.competitions.participants(organizationId, competitionId);
      await queryClient.cancelQueries({ queryKey: participantsKey, exact: true });
      const hadCachedList =
        queryClient.getQueryData<ListCompetitionParticipantsResponse>(participantsKey) !==
        undefined;
      queryClient.setQueryData<ListCompetitionParticipantsResponse>(participantsKey, (current) => {
        if (!current) return { participants: [entry] };
        const exists = current.participants.some((item) => item.id === entry.id);
        return {
          ...current,
          participants: exists
            ? current.participants.map((item) => (item.id === entry.id ? entry : item))
            : [...current.participants, entry],
        };
      });
      await Promise.all([
        ...(hadCachedList
          ? []
          : [queryClient.invalidateQueries({ queryKey: participantsKey, exact: true })]),
        invalidateOrganizationCompetitions(queryClient, organizationId),
        queryClient.invalidateQueries({ queryKey: queryKeys.competitions.teams(organizationId) }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.teams.competitionManagement(organizationId, competitionId),
        }),
      ]);
    },
  });
}

export function useRemoveCompetitionParticipantMutation(
  organizationId: string,
  competitionId: string,
) {
  const queryClient = useQueryClient();
  const participantsKey = queryKeys.competitions.participants(organizationId, competitionId);
  return useMutation({
    mutationFn: (entryId: string) =>
      removeCompetitionParticipant(organizationId, competitionId, entryId),
    onError: () => {
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: participantsKey, exact: true }),
        invalidateOrganizationCompetitions(queryClient, organizationId),
        queryClient.invalidateQueries({
          queryKey: queryKeys.teams.competitionManagement(organizationId, competitionId),
        }),
      ]);
    },
    onSuccess: async (_result, entryId) => {
      await queryClient.cancelQueries({ queryKey: participantsKey, exact: true });
      queryClient.setQueryData<ListCompetitionParticipantsResponse>(participantsKey, (current) =>
        current
          ? {
              ...current,
              participants: current.participants.filter((entry) => entry.id !== entryId),
            }
          : current,
      );
      await Promise.all([
        invalidateOrganizationCompetitions(queryClient, organizationId),
        queryClient.invalidateQueries({
          queryKey: queryKeys.teams.competitionManagement(organizationId, competitionId),
        }),
      ]);
    },
  });
}

export function usePublishCompetitionMutation(organizationId: string, competitionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: draftScope(organizationId, competitionId),
    mutationFn: () => publishCompetition(organizationId, competitionId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.competitions.draft(organizationId, competitionId),
        }),
        invalidateOrganizationCompetitions(queryClient, organizationId),
        invalidateExploreCatalog(queryClient),
      ]);
    },
  });
}

export function useCompetitionRegistrationMutation(organizationId: string, competitionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: draftScope(organizationId, competitionId),
    mutationFn: (action: "open" | "close") =>
      setCompetitionRegistration(organizationId, competitionId, action),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.competitions.draft(organizationId, competitionId),
        }),
        invalidateOrganizationCompetitions(queryClient, organizationId),
        invalidateExploreCatalog(queryClient),
      ]);
    },
  });
}

/**
 * Pause, resume, finish, archive or delete a draft. Every one changes the plan usage, the lists
 * and the portal link, so all of them are refreshed; a deleted draft drops its cached reads.
 */
export function useCompetitionLifecycleMutation(organizationId: string, competitionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    scope: draftScope(organizationId, competitionId),
    mutationFn: (command: CompetitionLifecycleCommand) =>
      runCompetitionLifecycleCommand(organizationId, competitionId, command),
    onSuccess: async (_result, command) => {
      const draftKey = queryKeys.competitions.draft(organizationId, competitionId);
      if (command.action === "delete_draft") queryClient.removeQueries({ queryKey: draftKey });
      await Promise.all([
        command.action === "delete_draft"
          ? Promise.resolve()
          : queryClient.invalidateQueries({ queryKey: draftKey }),
        invalidateOrganizationCompetitions(queryClient, organizationId),
        invalidateExploreCatalog(queryClient),
        queryClient.invalidateQueries({ queryKey: queryKeys.competitions.mine() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.billing.plan(organizationId) }),
      ]);
    },
  });
}

export function useUpdateCompetitionCoverMutation(organizationId: string, competitionId: string) {
  const queryClient = useQueryClient();
  const draftQueryKey = queryKeys.competitions.draft(organizationId, competitionId);
  return useMutation({
    scope: draftScope(organizationId, competitionId),
    mutationFn: async (cover: CoverSelection) => {
      const resolved =
        cover.kind === "file"
          ? {
              kind: "upload" as const,
              key: (
                await uploadCompetitionCover(
                  organizationId,
                  `${competitionId}-${Date.now()}`,
                  cover.file,
                )
              ).key,
            }
          : cover;
      return updateCompetitionCover(organizationId, competitionId, { cover: resolved });
    },
    onMutate: (cover) => {
      if (cover.kind !== "preset") return undefined;
      return beginOptimisticQueryPatch<CompetitionDraftDto>(
        queryClient,
        draftQueryKey,
        (current) => ({
          ...current,
          competition: { ...current.competition, cover },
        }),
      );
    },
    onError: (_error, _cover, context) => {
      context?.rollback();
    },
    onSuccess: async (draft, _cover, context) => {
      if (context) {
        context.commit(draft);
      } else {
        queryClient.setQueryData(draftQueryKey, draft);
      }
      await Promise.all([
        invalidateOrganizationCompetitions(queryClient, organizationId),
        invalidateExploreCatalog(queryClient),
      ]);
    },
  });
}

export function useUpdateCompetitionExploreListingMutation(
  organizationId: string,
  competitionId: string,
) {
  const queryClient = useQueryClient();
  const draftQueryKey = queryKeys.competitions.draft(organizationId, competitionId);
  return useMutation({
    scope: draftScope(organizationId, competitionId),
    mutationFn: (exploreListing: CompetitionExploreListingDto) =>
      updateCompetitionExploreListing(organizationId, competitionId, exploreListing),
    onMutate: (exploreListing) =>
      beginOptimisticQueryPatch<CompetitionDraftDto>(queryClient, draftQueryKey, (current) => ({
        ...current,
        competition: { ...current.competition, exploreListing },
      })),
    onError: (_error, _listing, context) => {
      context?.rollback();
    },
    onSuccess: async (draft, _listing, context) => {
      if (context) {
        context.commit(draft);
      } else {
        queryClient.setQueryData(draftQueryKey, draft);
      }
      await Promise.all([
        invalidateOrganizationCompetitions(queryClient, organizationId),
        invalidateExploreCatalog(queryClient),
      ]);
    },
  });
}

export function useCompetitionDraftQuery(
  organizationId: string,
  competitionId: string,
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.competitions.draft(organizationId, competitionId),
    queryFn: ({ signal }) => getCompetitionDraft(organizationId, competitionId, { signal }),
    enabled,
  });
}

export type CompetitionRulesRead =
  | { readonly kind: "rules"; readonly draft: CompetitionDraftDto }
  | { readonly kind: "refused"; readonly refusal: "forbidden" | "not_found" };

/**
 * The rules page keeps refusals as query values, so the cache's last successful read is the
 * refusal itself: a later transient error, or a remount, never brings back rules read before it.
 * Its own key keeps this shape apart from the setup page's draft cache.
 */
export function useCompetitionRulesQuery(organizationId: string, competitionId: string) {
  return useQuery({
    queryKey: queryKeys.competitions.rules(organizationId, competitionId),
    queryFn: async ({ signal }): Promise<CompetitionRulesRead> => {
      const readResult = await readKeepingRefusal(
        () => getCompetitionDraft(organizationId, competitionId, { signal }),
        (error) => (error instanceof CompetitionsClientError ? error.status : undefined),
      );
      if (readResult.outcome === "refused") {
        return { kind: "refused", refusal: refusalLabel(readResult.status) };
      }
      return { kind: "rules", draft: readResult.value };
    },
    // A refusal is asked again on the next visit or focus: access may have been granted since.
    staleTime: ({ state }) => (state.data?.kind === "refused" ? 0 : SEMI_STATIC_STALE_TIME_MS),
  });
}

/**
 * Uploads a chosen file first (keyed by `creationKey`), then creates the draft with the same key,
 * so retrying after a partial failure overwrites the object and returns the same draft.
 */
export function useCreateCompetitionDraftMutation(organizationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      request,
      cover,
    }: {
      readonly request: CreateCompetitionDraftRequest & { readonly creationKey: string };
      readonly cover: CoverSelection;
    }) => {
      const resolved =
        cover.kind === "file"
          ? {
              kind: "upload" as const,
              key: (await uploadCompetitionCover(organizationId, request.creationKey, cover.file))
                .key,
            }
          : cover;
      return createCompetitionDraft(organizationId, { ...request, cover: resolved });
    },
    onSuccess: async () => {
      await invalidateOrganizationCompetitions(queryClient, organizationId);
    },
  });
}
