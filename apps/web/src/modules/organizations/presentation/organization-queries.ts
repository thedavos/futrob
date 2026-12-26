import {
  infiniteQueryOptions,
  type InfiniteData,
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type {
  MemberAccessGrantDto,
  ChangeOrganizationRoleRequest,
  AcceptInvitationRequest,
  CreateCompetitionInvitationRequest,
  CreateOrganizationInvitationRequest,
  CreateOrganizationRequest,
  ListMemberAccessGrantsResponse,
  ListOrganizationInvitationsResponse,
  OrganizationInvitationStatusDto,
  OrganizationNameAvailabilityRequest,
  OrganizationProfileDto,
  OrganizationSlugAvailabilityRequest,
  UpdateOrganizationProfileRequest,
  UpsertAccessGrantRequest,
} from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { SEMI_STATIC_STALE_TIME_MS } from "@/shared/presentation/query/create-query-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { changeOrganizationLogo } from "./change-organization-logo.ts";
import { grantScopeQuery } from "./member-grants-model.ts";
import { organizationsBrowserClient } from "./organizations-browser-client.ts";

export function useMyMembershipsQuery({ enabled = true } = {}) {
  return useQuery({
    enabled,
    queryKey: queryKeys.organizations.mine(),
    queryFn: () => organizationsBrowserClient.listMine(),
  });
}

export function useCreateOrganizationMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateOrganizationRequest) => organizationsBrowserClient.create(input),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.organizations.mine() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.organizations.postAuthDestination() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.competitions.mine() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.authorization.all }),
      ]);
    },
  });
}

export function useCheckOrganizationNameMutation() {
  return useMutation({
    mutationFn: (input: OrganizationNameAvailabilityRequest) =>
      organizationsBrowserClient.checkNameAvailability(input),
  });
}

export function useCheckOrganizationSlugMutation() {
  return useMutation({
    mutationFn: (input: OrganizationSlugAvailabilityRequest) =>
      organizationsBrowserClient.checkSlugAvailability(input),
  });
}

export function useOrganizationProfileQuery(organizationId: string) {
  return useQuery({
    queryKey: queryKeys.organizations.profile(organizationId),
    queryFn: () => organizationsBrowserClient.getProfile(organizationId),
    staleTime: SEMI_STATIC_STALE_TIME_MS,
  });
}

async function storeSavedProfile(
  queryClient: QueryClient,
  organizationId: string,
  profile: OrganizationProfileDto,
): Promise<void> {
  const queryKey = queryKeys.organizations.profile(organizationId);
  // A read started before the save would bring the old profile back.
  await queryClient.cancelQueries({ queryKey, exact: true });
  queryClient.setQueryData(queryKey, profile);
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.organizations.mine() }),
    // Explore cards and details name the organizer.
    queryClient.invalidateQueries({ queryKey: [...queryKeys.competitions.all, "explore"] }),
  ]);
}

export function useUpdateOrganizationProfileMutation(organizationId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: UpdateOrganizationProfileRequest) =>
      organizationsBrowserClient.updateProfile(organizationId, input),
    onSuccess: (profile) => storeSavedProfile(queryClient, organizationId, profile),
  });
}

export function useChangeOrganizationLogoMutation(organizationId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (file: File | null) => changeOrganizationLogo(organizationId, file),
    onSuccess: (profile) => storeSavedProfile(queryClient, organizationId, profile),
  });
}

export function useAcceptInvitationMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: AcceptInvitationRequest) =>
      organizationsBrowserClient.acceptInvitation(input),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.organizations.mine() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.organizations.postAuthDestination() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.competitions.mine() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.authorization.all }),
      ]);
    },
  });
}

export function useCreateOrganizationInvitationMutation(organizationId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: CreateOrganizationInvitationRequest) =>
      organizationsBrowserClient.createOrganizationInvitation(organizationId, input),
    onSuccess: async () => {
      // Only the pending invitations projection gains the newly issued link.
      await queryClient.invalidateQueries({
        queryKey: queryKeys.organizations.invitations(organizationId, "pending"),
      });
    },
  });
}

/** One page of a status; `denied` ends the list so the section shows the permission state. */
export type OrganizationInvitationsPage =
  | ({ readonly kind: "data" } & ListOrganizationInvitationsResponse)
  | { readonly kind: "denied" };

export function organizationInvitationsQueryOptions(
  organizationId: string,
  status: OrganizationInvitationStatusDto,
) {
  return infiniteQueryOptions<
    OrganizationInvitationsPage,
    Error,
    InfiniteData<OrganizationInvitationsPage, string | undefined>,
    ReturnType<typeof queryKeys.organizations.invitations>,
    string | undefined
  >({
    queryKey: queryKeys.organizations.invitations(organizationId, status),
    queryFn: async ({ pageParam, signal }) => {
      try {
        return {
          kind: "data",
          ...(await organizationsBrowserClient.listInvitations(
            organizationId,
            { status, cursor: pageParam },
            { signal },
          )),
        };
      } catch (error) {
        if (error instanceof FutrobApiError && [401, 403, 404].includes(error.status)) {
          return { kind: "denied" };
        }
        throw error;
      }
    },
    initialPageParam: undefined,
    getNextPageParam: (page) => (page.kind === "data" ? (page.nextCursor ?? undefined) : undefined),
  });
}

export function useOrganizationInvitationsQuery(
  organizationId: string,
  status: OrganizationInvitationStatusDto,
  enabled: boolean,
) {
  return useInfiniteQuery({
    ...organizationInvitationsQueryOptions(organizationId, status),
    enabled,
  });
}

export function useRevokeOrganizationInvitationMutation(organizationId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (invitationId: string) =>
      organizationsBrowserClient.revokeInvitation(organizationId, invitationId),
    onSuccess: async (_data, invitationId) => {
      const pendingKey = queryKeys.organizations.invitations(organizationId, "pending");
      await queryClient.cancelQueries({ queryKey: pendingKey, exact: true });
      queryClient.setQueryData<InfiniteData<OrganizationInvitationsPage, string | undefined>>(
        pendingKey,
        (current) =>
          current
            ? {
                ...current,
                pages: current.pages.map((page) =>
                  page.kind === "data"
                    ? {
                        ...page,
                        invitations: page.invitations.filter((item) => item.id !== invitationId),
                      }
                    : page,
                ),
              }
            : current,
      );
    },
    // A 409 means someone decided the invitation first; refresh either way to show its status.
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: queryKeys.organizations.invitationsAll(organizationId),
      }),
  });
}

export function useCreateCompetitionInvitationMutation(
  organizationId: string,
  competitionId: string,
) {
  return useMutation({
    mutationFn: (input: CreateCompetitionInvitationRequest) =>
      organizationsBrowserClient.createCompetitionInvitation(organizationId, competitionId, input),
  });
}

export function organizationMembersQueryOptions(organizationId: string) {
  return {
    queryKey: queryKeys.organizations.members(organizationId),
    queryFn: async ({ signal }: { readonly signal: AbortSignal }) => {
      try {
        return {
          kind: "data" as const,
          ...(await organizationsBrowserClient.listMembers(organizationId, { signal })),
        };
      } catch (error) {
        if (error instanceof FutrobApiError && [401, 403, 404].includes(error.status)) {
          return { kind: "denied" as const };
        }
        throw error;
      }
    },
  };
}

type OrganizationMembersQueryData = Awaited<
  ReturnType<ReturnType<typeof organizationMembersQueryOptions>["queryFn"]>
>;

export function useOrganizationMembersQuery(organizationId: string, enabled: boolean) {
  return useQuery({ ...organizationMembersQueryOptions(organizationId), enabled });
}

export function useChangeMemberRoleMutation(organizationId: string, actorId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: ChangeOrganizationRoleRequest) =>
      organizationsBrowserClient.changeMemberRole(organizationId, actorId, input),
    onSuccess: async (assignment) => {
      // Keep the confirmed role even if the refresh below fails; access is left to the refresh.
      queryClient.setQueryData(
        queryKeys.organizations.members(organizationId),
        (current: OrganizationMembersQueryData | undefined) =>
          current?.kind === "data"
            ? {
                ...current,
                members: current.members.map((member) =>
                  member.actorId === assignment.actorId
                    ? { ...member, role: assignment.role }
                    : member,
                ),
              }
            : current,
      );
      // A role change can alter the manager's own capabilities and workspace list.
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.organizations.members(organizationId),
        }),
        queryClient.invalidateQueries({ queryKey: queryKeys.organizations.mine() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.authorization.all }),
      ]);
    },
  });
}

export function useMemberGrantsQuery(organizationId: string, actorId: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.organizations.memberGrants(organizationId, actorId),
    queryFn: ({ signal }) =>
      organizationsBrowserClient.listMemberGrants(organizationId, actorId, { signal }),
    enabled,
  });
}

function useInvalidateMemberGrants(organizationId: string, actorId: string) {
  const queryClient = useQueryClient();
  // A grant can change the viewer's own access too when they manage themselves.
  return () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: queryKeys.organizations.memberGrants(organizationId, actorId),
      }),
      queryClient.invalidateQueries({ queryKey: queryKeys.authorization.all }),
    ]);
}

export function useGrantMemberPermissionMutation(organizationId: string, actorId: string) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateMemberGrants(organizationId, actorId);
  return useMutation({
    mutationFn: (input: UpsertAccessGrantRequest) => organizationsBrowserClient.upsertGrant(input),
    onSuccess: async (grant, input) => {
      const grantsKey = queryKeys.organizations.memberGrants(organizationId, actorId);
      await queryClient.cancelQueries({ queryKey: grantsKey, exact: true });
      const nextGrant: MemberAccessGrantDto = {
        ...grant,
        competitionId:
          input.competitionId ?? (grant.scopeType === "competition" ? grant.scopeId : null),
      };
      queryClient.setQueryData<ListMemberAccessGrantsResponse>(grantsKey, (current) => {
        if (!current) return { grants: [nextGrant] };
        const exists = current.grants.some((item) => item.id === nextGrant.id);
        return {
          grants: exists
            ? current.grants.map((item) => (item.id === nextGrant.id ? nextGrant : item))
            : [nextGrant, ...current.grants],
        };
      });
      await invalidate();
    },
  });
}

export function useRevokeMemberGrantMutation(organizationId: string, actorId: string) {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateMemberGrants(organizationId, actorId);
  return useMutation({
    mutationFn: (grant: MemberAccessGrantDto) =>
      organizationsBrowserClient.revokeGrant(grant.id, grantScopeQuery(grant)),
    onSuccess: async (_data, grant) => {
      const grantsKey = queryKeys.organizations.memberGrants(organizationId, actorId);
      await queryClient.cancelQueries({ queryKey: grantsKey, exact: true });
      queryClient.setQueryData<ListMemberAccessGrantsResponse>(grantsKey, (current) =>
        current ? { grants: current.grants.filter((item) => item.id !== grant.id) } : current,
      );
    },
    // A 404 means the grant is already gone; refresh either way to show the current list.
    onSettled: invalidate,
  });
}
