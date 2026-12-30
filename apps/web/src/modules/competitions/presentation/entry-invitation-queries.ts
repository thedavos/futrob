import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AcceptEntryInvitationRequest,
  InviteTeamCaptainRequest,
  ListSentEntryInvitationsResponse,
} from "@futrob/api-contracts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import {
  acceptEntryInvitation,
  declineEntryInvitation,
  getEntryInvitationLink,
  getPublicEntryInvitationLink,
  inviteTeamCaptain,
  listMyEntryInvitations,
  listSentEntryInvitations,
  previewEntryInvitation,
  regenerateEntryInvitationLink,
  revokeEntryInvitation,
  searchEntryInvitees,
  type EntryInvitationReference,
} from "./entry-invitations-browser-client.ts";

export function referenceKey(reference: EntryInvitationReference): string {
  return "code" in reference ? `link:${reference.code}` : `id:${reference.invitationId}`;
}

export function useSentEntryInvitationsQuery(
  organizationId: string,
  competitionId: string,
  enabled: boolean,
) {
  return useQuery({
    queryKey: queryKeys.competitions.entryInvitations(organizationId, competitionId),
    queryFn: ({ signal }) => listSentEntryInvitations(organizationId, competitionId, { signal }),
    enabled,
  });
}

/** The link is created on first read, so it is fetched only while the link tab is open. */
export function useEntryInvitationLinkQuery(
  organizationId: string,
  competitionId: string,
  enabled: boolean,
) {
  return useQuery({
    queryKey: queryKeys.competitions.entryInvitationLink(organizationId, competitionId),
    queryFn: () => getEntryInvitationLink(organizationId, competitionId),
    enabled,
    staleTime: Number.POSITIVE_INFINITY,
  });
}

export function useEntryInvitationCommands(organizationId: string, competitionId: string) {
  const queryClient = useQueryClient();
  const sentKey = queryKeys.competitions.entryInvitations(organizationId, competitionId);
  const refreshSent = () => queryClient.invalidateQueries({ queryKey: sentKey, exact: true });
  const invite = useMutation({
    mutationFn: (input: InviteTeamCaptainRequest) =>
      inviteTeamCaptain(organizationId, competitionId, input),
    onSuccess: async (created) => {
      await queryClient.cancelQueries({ queryKey: sentKey, exact: true });
      const hadCachedList =
        queryClient.getQueryData<ListSentEntryInvitationsResponse>(sentKey) !== undefined;
      queryClient.setQueryData<ListSentEntryInvitationsResponse>(sentKey, (current) => {
        if (!current) return { invitations: [created] };
        // Only one per player can be pending: inviting again withdraws an expired one.
        const others = current.invitations.map((item) =>
          item.id !== created.id &&
          item.inviteeActorId === created.inviteeActorId &&
          item.status === "pending"
            ? { ...item, status: "revoked" as const, respondedAt: created.createdAt }
            : item,
        );
        const exists = others.some((item) => item.id === created.id);
        return {
          invitations: exists
            ? others.map((item) => (item.id === created.id ? created : item))
            : [created, ...others],
        };
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [...sentKey, "invitee-search"] }),
        ...(hadCachedList ? [] : [refreshSent()]),
      ]);
    },
  });
  const revoke = useMutation({
    mutationFn: (invitationId: string) =>
      revokeEntryInvitation(organizationId, competitionId, invitationId),
    onError: () => {
      void refreshSent();
    },
    onSuccess: async (_result, invitationId) => {
      const respondedAt = new Date().toISOString();
      await queryClient.cancelQueries({ queryKey: sentKey, exact: true });
      queryClient.setQueryData<ListSentEntryInvitationsResponse>(sentKey, (current) =>
        current
          ? {
              invitations: current.invitations.map((invitation) =>
                invitation.id === invitationId
                  ? { ...invitation, status: "revoked", respondedAt }
                  : invitation,
              ),
            }
          : current,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [...sentKey, "invitee-search"] }),
        refreshSent(),
      ]);
    },
  });
  const regenerateLink = useMutation({
    mutationFn: () => regenerateEntryInvitationLink(organizationId, competitionId),
    onSuccess: (link) =>
      queryClient.setQueryData(
        queryKeys.competitions.entryInvitationLink(organizationId, competitionId),
        link,
      ),
  });
  const search = useCallback(
    (query: string, options?: { readonly signal?: AbortSignal }) =>
      searchEntryInvitees(organizationId, competitionId, query, options),
    [organizationId, competitionId],
  );
  return { invite, revoke, regenerateLink, search };
}

export function useEntryInvitationPreviewQuery(reference: EntryInvitationReference) {
  return useQuery({
    queryKey: queryKeys.competitions.entryInvitation(referenceKey(reference)),
    queryFn: ({ signal }) => previewEntryInvitation(reference, { signal }),
    retry: false,
    refetchOnWindowFocus: false,
  });
}

export function usePublicEntryInvitationLinkQuery(code: string) {
  return useQuery({
    queryKey: queryKeys.competitions.publicEntryInvitationLink(code),
    queryFn: ({ signal }) => getPublicEntryInvitationLink(code, { signal }),
    retry: false,
    refetchOnWindowFocus: false,
  });
}

export function useMyEntryInvitationsQuery() {
  return useQuery({
    queryKey: queryKeys.competitions.myEntryInvitations(),
    queryFn: ({ signal }) => listMyEntryInvitations({ signal }),
  });
}

export function useRespondToEntryInvitation(reference: EntryInvitationReference) {
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.activities.all }),
      queryClient.invalidateQueries({ queryKey: queryKeys.competitions.myEntryInvitations() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.competitions.mine() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.players.meTeams() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.authorization.all }),
    ]);
  return {
    accept: useMutation({
      mutationFn: (input: AcceptEntryInvitationRequest) => acceptEntryInvitation(reference, input),
      onSuccess: refresh,
    }),
    decline: useMutation({
      mutationFn: (invitationId: string) => declineEntryInvitation(invitationId),
      onSuccess: refresh,
    }),
  };
}
