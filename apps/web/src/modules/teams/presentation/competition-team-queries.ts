import {
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from "@tanstack/react-query";
import type {
  ChangeRosterRoleRequest,
  CompetitionTeamManagementDetailResponse,
  CompetitionTeamManagementListResponse,
  CompetitionTeamManagementRosterDto,
  ConnectTeamExternalClubRequest,
  CreateRosterInvitationRequestInput,
  ListCompetitionParticipantsResponse,
  RosterMembershipRoleDto,
} from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { invalidateOrganizationCompetitions } from "@/modules/competitions/presentation/organization-competitions-cache.ts";
import { patchQueryData } from "@/shared/presentation/query/patch-query-data.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import {
  readKeepingRefusal,
  storedReadStaleTime,
  type StoredRead,
} from "@/shared/presentation/query/stored-refusal.ts";
import { teamsBrowserClient } from "./teams-browser-client.ts";

export function useCompetitionTeamManagementQuery(organizationId: string, competitionId: string) {
  type Page = Awaited<ReturnType<typeof teamsBrowserClient.listCompetitionManagement>>;
  return useInfiniteQuery<
    Page,
    Error,
    InfiniteData<Page>,
    ReturnType<typeof queryKeys.teams.competitionManagement>,
    string | undefined
  >({
    queryKey: queryKeys.teams.competitionManagement(organizationId, competitionId),
    queryFn: ({ pageParam }) =>
      teamsBrowserClient.listCompetitionManagement(organizationId, competitionId, {
        cursor: pageParam,
        limit: 25,
      }),
    initialPageParam: undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: organizationId.length > 0 && competitionId.length > 0,
  });
}

type ManagementPage = Awaited<ReturnType<typeof teamsBrowserClient.listCompetitionManagement>>;

/** Walks every cursor page of the competition team list. Callers decide what to keep from each row. */
export async function listEveryCompetitionManagementPage(
  organizationId: string,
  competitionId: string,
  limit: number,
): Promise<ManagementPage["items"]> {
  const items: Array<ManagementPage["items"][number]> = [];
  let cursor: string | undefined;
  do {
    const page = await teamsBrowserClient.listCompetitionManagement(organizationId, competitionId, {
      cursor,
      limit,
    });
    items.push(...page.items);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return items;
}

export type CompetitionManagementAllRead = StoredRead<ManagementPage["items"]>;

/**
 * Canonical full-list read for competition team management, storing authoritative refusals
 * so every consumer (setup club names, standings names, team stats names, sanctions) shares
 * one cache entry and drops stale labels immediately on revocation.
 */
export function competitionManagementAllQueryOptions(
  organizationId: string,
  competitionId: string,
) {
  return queryOptions({
    queryKey: queryKeys.teams.competitionManagementAll(organizationId, competitionId),
    queryFn: (): Promise<CompetitionManagementAllRead> =>
      readKeepingRefusal(
        () => listEveryCompetitionManagementPage(organizationId, competitionId, 50),
        (error) => (error instanceof FutrobApiError ? error.status : undefined),
      ),
    staleTime: storedReadStaleTime,
  });
}

/** Loads every management page so setup can map team ids to club names without fetch-in-effect. */
export function useCompetitionTeamClubNamesQuery(organizationId: string, competitionId: string) {
  return useQuery({
    ...competitionManagementAllQueryOptions(organizationId, competitionId),
    enabled: organizationId.length > 0 && competitionId.length > 0,
    select: (read) => {
      const names: Record<string, string> = {};
      if (read.outcome === "value") {
        for (const item of read.value) {
          if (item.externalClub) names[item.team.id] = item.externalClub.externalClubName;
        }
      }
      return names;
    },
  });
}

export function useCompetitionTeamManagementDetailQuery(
  organizationId: string,
  competitionId: string,
  teamId: string | null,
) {
  return useQuery({
    queryKey: queryKeys.teams.competitionManagementDetail(
      organizationId,
      competitionId,
      teamId ?? "",
    ),
    queryFn: () =>
      teamsBrowserClient.getCompetitionTeamManagement(organizationId, competitionId, teamId!),
    enabled: organizationId.length > 0 && competitionId.length > 0 && Boolean(teamId),
  });
}

type TeamMutationScope = {
  readonly organizationId: string;
  readonly competitionId: string;
  readonly teamId: string;
};

async function invalidateTeamManagement(
  queryClient: QueryClient,
  { organizationId, competitionId }: Pick<TeamMutationScope, "organizationId" | "competitionId">,
): Promise<void> {
  // Prefix invalidation covers the infinite list, the shared `all` entry, and every team detail.
  await queryClient.invalidateQueries({
    queryKey: queryKeys.teams.competitionManagement(organizationId, competitionId),
  });
}

export function useChangeRosterRoleMutation(scope: TeamMutationScope) {
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all([
      invalidateTeamManagement(queryClient, scope),
      queryClient.invalidateQueries({ queryKey: queryKeys.players.meTeams() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.authorization.all }),
    ]);
  return useMutation({
    mutationFn: (input: { readonly membershipId: string } & ChangeRosterRoleRequest) =>
      teamsBrowserClient.changeRosterRole(
        scope.organizationId,
        scope.competitionId,
        scope.teamId,
        input.membershipId,
        { role: input.role },
      ),
    onMutate: async (input) => ({
      rollback: await patchQueryData<CompetitionTeamManagementDetailResponse>(
        queryClient,
        teamDetailKey(scope),
        {
          apply: (detail) => ({
            ...detail,
            members: detail.members.map((member) => ({
              ...member,
              membership: {
                ...member.membership,
                role: roleAfterChange(member.membership, input.membershipId, input.role),
              },
            })),
          }),
          revert: (detail, previous) => ({
            ...detail,
            members: detail.members.map((member) => {
              const before = previous.members.find(
                (candidate) => candidate.membership.id === member.membership.id,
              )?.membership;
              if (
                !before ||
                roleAfterChange(before, input.membershipId, input.role) === before.role
              ) {
                return member;
              }
              return { ...member, membership: { ...member.membership, role: before.role } };
            }),
          }),
        },
      ),
    }),
    onError: (_error, _input, context) => {
      context?.rollback();
      void refresh();
    },
    onSuccess: refresh,
  });
}

export function useSetRosterOpenMutation(scope: TeamMutationScope) {
  const queryClient = useQueryClient();
  const refresh = () => invalidateTeamManagement(queryClient, scope);
  return useMutation({
    mutationFn: (open: boolean) =>
      open
        ? teamsBrowserClient.openRoster(scope.organizationId, scope.competitionId, scope.teamId)
        : teamsBrowserClient.closeRoster(scope.organizationId, scope.competitionId, scope.teamId),
    onMutate: async (open) => {
      type ListData = InfiniteData<CompetitionTeamManagementListResponse>;
      const mapTeamRoster = (
        list: ListData,
        roster: (current: CompetitionTeamManagementRosterDto) => CompetitionTeamManagementRosterDto,
      ): ListData => ({
        ...list,
        pages: list.pages.map((page) => ({
          ...page,
          items: page.items.map((item) =>
            item.team.id === scope.teamId ? { ...item, roster: roster(item.roster) } : item,
          ),
        })),
      });
      const rollbacks = await Promise.all([
        patchQueryData<CompetitionTeamManagementDetailResponse>(queryClient, teamDetailKey(scope), {
          apply: (detail) => ({ ...detail, roster: rosterSetOpen(detail.roster, open) }),
          revert: (detail, previous) => ({ ...detail, roster: previous.roster }),
        }),
        patchQueryData<ListData>(
          queryClient,
          queryKeys.teams.competitionManagement(scope.organizationId, scope.competitionId),
          {
            apply: (list) => mapTeamRoster(list, (roster) => rosterSetOpen(roster, open)),
            revert: (list, previous) => {
              const before = previous.pages
                .flatMap((page) => page.items)
                .find((item) => item.team.id === scope.teamId)?.roster;
              return before ? mapTeamRoster(list, () => before) : list;
            },
          },
        ),
      ]);
      return { rollback: () => rollbacks.forEach((rollback) => rollback()) };
    },
    onError: (_error, _open, context) => {
      context?.rollback();
      void refresh();
    },
    onSuccess: refresh,
  });
}

function teamDetailKey({ organizationId, competitionId, teamId }: TeamMutationScope) {
  return queryKeys.teams.competitionManagementDetail(organizationId, competitionId, teamId);
}

/** The API reports a roster as closed exactly when it has a lock time. */
function rosterSetOpen(
  roster: CompetitionTeamManagementRosterDto,
  open: boolean,
): CompetitionTeamManagementRosterDto {
  if (open) return { ...roster, state: "open", lockedAt: null };
  return { ...roster, state: "closed", lockedAt: roster.lockedAt ?? new Date().toISOString() };
}

/** A Team has one captain, so naming a new one demotes the previous captain to player. */
function roleAfterChange(
  membership: { readonly id: string; readonly role: RosterMembershipRoleDto },
  changedId: string,
  role: RosterMembershipRoleDto,
): RosterMembershipRoleDto {
  if (membership.id === changedId) return role;
  if (role === "captain" && membership.role === "captain") return "player";
  return membership.role;
}

export function useConnectExternalClubMutation(scope: TeamMutationScope) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ConnectTeamExternalClubRequest) =>
      teamsBrowserClient.connectExternalClub(
        scope.organizationId,
        scope.competitionId,
        scope.teamId,
        input,
      ),
    onSuccess: () => invalidateTeamManagement(queryClient, scope),
  });
}

export function useCreateRosterInvitationMutation(scope: TeamMutationScope) {
  return useMutation({
    mutationFn: (input: CreateRosterInvitationRequestInput) =>
      teamsBrowserClient.createRosterInvitation(
        scope.organizationId,
        scope.competitionId,
        scope.teamId,
        input,
      ),
  });
}

export function useDecideTeamEntryMutation(
  organizationId: string,
  competitionId: string,
  _teamId: string,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { readonly entryId: string; readonly decision: "approve" | "reject" }) =>
      teamsBrowserClient.decideEntry(organizationId, competitionId, input.entryId, input.decision),
    onSuccess: async (entry) => {
      const participantsKey = queryKeys.competitions.participants(organizationId, competitionId);
      const detailKey = queryKeys.teams.competitionManagementDetail(
        organizationId,
        competitionId,
        entry.teamId,
      );
      const managementKey = queryKeys.teams.competitionManagement(organizationId, competitionId);
      await Promise.all([
        queryClient.cancelQueries({ queryKey: participantsKey, exact: true }),
        queryClient.cancelQueries({ queryKey: detailKey, exact: true }),
        queryClient.cancelQueries({ queryKey: managementKey, exact: true }),
      ]);
      // Update caches that the server's confirmed entry lets us reconstruct directly.
      queryClient.setQueryData<ListCompetitionParticipantsResponse>(participantsKey, (current) =>
        current
          ? {
              ...current,
              participants: current.participants.map((item) =>
                item.id === entry.id ? entry : item,
              ),
            }
          : current,
      );
      queryClient.setQueryData<CompetitionTeamManagementDetailResponse>(detailKey, (current) =>
        current && current.entry.id === entry.id
          ? { ...current, entry: { ...current.entry, status: entry.status } }
          : current,
      );
      queryClient.setQueryData<InfiniteData<CompetitionTeamManagementListResponse>>(
        managementKey,
        (current) =>
          current
            ? {
                ...current,
                pages: current.pages.map((page) => ({
                  ...page,
                  items: page.items.map((item) =>
                    item.entry.id === entry.id
                      ? { ...item, entry: { ...item.entry, status: entry.status } }
                      : item,
                  ),
                })),
              }
            : current,
      );
      // Invalidate derived projections (counts, full club-name map, and effective permissions).
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.teams.competitionManagementAll(organizationId, competitionId),
          exact: true,
        }),
        invalidateOrganizationCompetitions(queryClient, organizationId),
        queryClient.invalidateQueries({ queryKey: queryKeys.authorization.all }),
      ]);
    },
  });
}
