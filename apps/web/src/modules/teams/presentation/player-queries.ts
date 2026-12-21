import { useContext } from "react";
import { SessionActorContext } from "@/shared/presentation/query/session-actor.ts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AcceptRosterInvitationRequest,
  AddMyPlayerGameAccountRequest,
  AssociateMyPlayerExternalClubRequest,
  AssociateMyPlayerExternalClubResponse,
  GetMyPlayerProfileResponse,
  ListMyRosterInvitationsResponse,
  RespondToRosterInvitationRequest,
  SetActiveTeamRequest,
  UpdateMyPlayerGameAccountRequest,
} from "@futrob/api-contracts";
import { invalidateEffectiveAccessQueries } from "@/shared/presentation/query/invalidate-effective-access.ts";
import { patchQueryData } from "@/shared/presentation/query/patch-query-data.ts";
import { SEMI_STATIC_STALE_TIME_MS } from "@/shared/presentation/query/create-query-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { teamsBrowserClient } from "./teams-browser-client.ts";

export function useMyPlayerProfileQuery() {
  return useQuery({
    queryKey: queryKeys.players.me(),
    queryFn: () => teamsBrowserClient.getMyProfile(),
    staleTime: SEMI_STATIC_STALE_TIME_MS,
  });
}

export function useMyTeamsQuery() {
  return useQuery({
    queryKey: queryKeys.players.meTeams(),
    queryFn: () => teamsBrowserClient.getMyTeams(),
  });
}

export function useAddMyGameAccountMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: AddMyPlayerGameAccountRequest) =>
      teamsBrowserClient.addMyGameAccount(input),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.players.me() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.gameData.meRecentMatches() }),
      ]);
    },
  });
}

export function useUpdateMyGameAccountMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: UpdateMyPlayerGameAccountRequest & { readonly accountId: string }) =>
      teamsBrowserClient.updateMyGameAccount(input.accountId, {
        identifier: input.identifier,
        platform: input.platform,
        gameEdition: input.gameEdition,
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.players.me() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.gameData.meRecentMatches() }),
      ]);
    },
  });
}

export function useAssociateMyExternalClubMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    // Report a failed confirmation immediately. Never queue a club to be added on reconnect.
    networkMode: "always",
    onMutate: (input) => {
      const profile = queryClient.getQueryData<GetMyPlayerProfileResponse>(queryKeys.players.me());
      return { alreadyLinked: clubIndex(profile?.externalClubs ?? [], input) !== -1 };
    },
    mutationFn: (input: AssociateMyPlayerExternalClubRequest) =>
      teamsBrowserClient.associateMyExternalClub(input),
    onSuccess: async (data) => {
      const queryKey = queryKeys.players.me();
      // A read started before the association would hide the new club.
      await queryClient.cancelQueries({ queryKey, exact: true });
      const loaded = queryClient.getQueryData<GetMyPlayerProfileResponse>(queryKey);
      queryClient.setQueryData(queryKey, profileWithAssociatedClub(loaded, data));
      // Without a loaded profile the answer lacks its accounts and other clubs.
      if (!loaded) void queryClient.invalidateQueries({ queryKey, exact: true });
      void queryClient.invalidateQueries({ queryKey: queryKeys.gameData.meRecentMatches() });
    },
  });
}

export function useSetActiveTeamMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: SetActiveTeamRequest) => teamsBrowserClient.setActiveTeam(input),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.players.meTeams() }),
        invalidateEffectiveAccessQueries(queryClient),
      ]);
    },
  });
}

export function useAcceptRosterInvitationMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: AcceptRosterInvitationRequest) =>
      teamsBrowserClient.acceptRosterInvitation(input),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.players.meTeams() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.players.me() }),
        invalidateEffectiveAccessQueries(queryClient),
      ]);
    },
  });
}

export function useMyNextEncounterQuery(enabled = true) {
  const actorId = useContext(SessionActorContext);
  return useQuery({
    queryKey: queryKeys.players.nextEncounterForActor(actorId),
    queryFn: () => teamsBrowserClient.getMyNextEncounter(),
    enabled,
  });
}

export function useMyRosterInvitationsQuery() {
  return useQuery({
    queryKey: queryKeys.players.meRosterInvitations(),
    queryFn: () => teamsBrowserClient.listMyRosterInvitations(),
  });
}

export function useRespondToRosterInvitationMutation() {
  const queryClient = useQueryClient();
  const refreshInbox = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.players.meRosterInvitations() }),
      queryClient.invalidateQueries({ queryKey: queryKeys.activities.all }),
    ]);

  return useMutation({
    mutationFn: (input: RespondToRosterInvitationRequest & { readonly invitationId: string }) =>
      teamsBrowserClient.respondToRosterInvitation(input.invitationId, { action: input.action }),
    // Only a decline is shown before the server answers: accepting grants Team access.
    onMutate: async (input) => {
      if (input.action !== "decline") return { rollback: () => {} };
      const respondedAt = new Date().toISOString();
      return {
        rollback: await patchQueryData<ListMyRosterInvitationsResponse>(
          queryClient,
          queryKeys.players.meRosterInvitations(),
          {
            apply: (inbox) => ({
              invitations: inbox.invitations.map((invitation) =>
                invitation.invitationId === input.invitationId
                  ? { ...invitation, status: "declined", respondedAt }
                  : invitation,
              ),
            }),
            revert: (inbox, previous) => ({
              invitations: inbox.invitations.map((invitation) =>
                invitation.invitationId === input.invitationId
                  ? (previous.invitations.find(
                      (before) => before.invitationId === input.invitationId,
                    ) ?? invitation)
                  : invitation,
              ),
            }),
          },
        ),
      };
    },
    onError: (_error, _input, context) => {
      context?.rollback();
      void refreshInbox();
    },
    onSuccess: async (data) => {
      if (data.status === "accepted") {
        await Promise.all([
          refreshInbox(),
          queryClient.invalidateQueries({ queryKey: queryKeys.players.meTeams() }),
          queryClient.invalidateQueries({ queryKey: queryKeys.players.me() }),
          invalidateEffectiveAccessQueries(queryClient),
        ]);
      } else {
        await refreshInbox();
      }
    },
  });
}

function clubIndex(
  clubs: GetMyPlayerProfileResponse["externalClubs"],
  club: Pick<AssociateMyPlayerExternalClubRequest, "providerKey" | "externalClubId">,
) {
  return clubs.findIndex(
    (item) => item.providerKey === club.providerKey && item.externalClubId === club.externalClubId,
  );
}

function profileWithAssociatedClub(
  current: GetMyPlayerProfileResponse | undefined,
  data: AssociateMyPlayerExternalClubResponse,
): GetMyPlayerProfileResponse {
  // The first club is active until the player chooses one. Replace existing entries in place.
  const externalClubs = [...(current?.externalClubs ?? [])];
  const index = clubIndex(externalClubs, data.externalClub);
  if (index < 0) externalClubs.push(data.externalClub);
  else externalClubs[index] = data.externalClub;
  return {
    ...current,
    profile: data.profile,
    gameAccounts: current?.gameAccounts ?? [],
    externalClubs,
  };
}
