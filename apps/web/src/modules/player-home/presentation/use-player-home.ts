import { useSyncExternalStore } from "react";
import { MS_PER_DAY, type ClockPort } from "@futrob/shared-kernel";
import { useQueryClient } from "@tanstack/react-query";
import type {
  GetMyGameProfileResponse,
  GetMyPlayerProfileResponse,
  GetMyRecentMatchesResponse,
  PlayerRecentProviderMatchDto,
} from "@futrob/api-contracts";
import { useMyAccessibleCompetitionsQuery } from "@/modules/competitions/presentation/competition-queries.ts";
import {
  playerDataScope,
  useMyGameProfileQuery,
  useMyRecentMatchesQuery,
} from "@/modules/statistics/presentation/statistics-queries.ts";
import {
  useMyNextEncounterQuery,
  useMyPlayerProfileQuery,
  useMyRosterInvitationsQuery,
} from "@/modules/teams/presentation/player-queries.ts";
import { displayStatusFor } from "@/modules/teams/presentation/invitation-inbox-model.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import {
  resolvePlayerHome,
  homeLead,
  nextLeadChange,
  type PlayerHomeFacts,
  type PlayerHomeLayout,
} from "./player-home-model.ts";

export type PlayerHomeSlotStatus =
  | { readonly kind: "loading" }
  | { readonly kind: "error"; readonly retry: () => void }
  | { readonly kind: "ready" }
  | { readonly kind: "refreshing"; readonly updatedAt: Date; readonly retry: () => void };

export type PlayerHomeSlots = {
  readonly hero: PlayerHomeSlotStatus;
  readonly invitations: PlayerHomeSlotStatus;
  readonly eaCard: PlayerHomeSlotStatus;
  readonly performance: PlayerHomeSlotStatus;
  readonly lastMatch: PlayerHomeSlotStatus;
  readonly competitions: PlayerHomeSlotStatus;
};

export type PlayerHomeView =
  | { readonly phase: "loading" }
  | { readonly phase: "error"; readonly retry: () => void }
  | {
      readonly phase: "ready";
      readonly layout: PlayerHomeLayout;
      readonly facts: PlayerHomeFacts;
      readonly invitationTeam?: string;
      readonly slots: PlayerHomeSlots;
      readonly refreshMatches: () => Promise<void>;
      readonly matchesRefreshing: boolean;
    };

type QueryLike<T> = {
  readonly data: T | undefined;
  readonly dataUpdatedAt: number;
  readonly isPending: boolean;
  readonly isError: boolean;
  readonly isFetching: boolean;
  readonly refetch: () => void;
};

export function usePlayerHome(
  externalClubId: string | undefined,
  profileReady: boolean,
  clock: ClockPort = systemClock,
): PlayerHomeView {
  const queryClient = useQueryClient();
  const profileQuery = useMyPlayerProfileQuery();
  const dataScope = playerDataScope(profileQuery.data);
  const recentQuery = useMyRecentMatchesQuery(externalClubId, profileReady, dataScope);
  const profileScope = externalClubId ? { externalClubId } : {};
  const gameProfileQuery = useMyGameProfileQuery(profileScope, profileReady, dataScope);
  const competitionsQuery = useMyAccessibleCompetitionsQuery();
  const invitationsQuery = useMyRosterInvitationsQuery();
  const nextEncounterQuery = useMyNextEncounterQuery(profileReady);

  const refreshMatches = async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: queryKeys.gameData.meRecentMatches(externalClubId),
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.gameData.meGameProfile(profileScope),
      }),
    ]);
  };

  const matchesRefreshing = recentQuery.isRefetching || gameProfileQuery.isRefetching;
  if (profileQuery.isPending) return { phase: "loading" };
  if (!profileQuery.data) return { phase: "error", retry: () => void profileQuery.refetch() };

  const now = clock.now();
  const pending =
    invitationsQuery.data?.invitations.filter(
      (item) => displayStatusFor(item.status, item.expiresAt, now) === "pending",
    ) ?? [];
  const facts = factsFromQueries({
    externalClubId,
    profile: profileQuery.data,
    recent: recentQuery.data,
    gameProfile: gameProfileQuery.data,
    competitions: competitionsQuery.data?.competitions ?? [],
    nextEncounter: nextEncounterQuery.data?.encounter ?? null,
    pendingInvitations: pending.length,
  });
  const layout = resolvePlayerHome(facts);

  return {
    phase: "ready",
    layout,
    invitationTeam: pending.length === 1 ? pending[0].teamName : undefined,
    facts,
    slots: {
      hero: combineSlotStatus([nextEncounterQuery, competitionsQuery, profileQuery]),
      invitations: slotStatus(invitationsQuery),
      // Only the competitions tell whether an incomplete EA profile matters.
      eaCard:
        layout.kind !== "dashboard" && competitionsQuery.isPending
          ? { kind: "loading" }
          : slotStatus(profileQuery),
      performance: slotStatus(gameProfileQuery),
      lastMatch: slotStatus(recentQuery),
      competitions: slotStatus(competitionsQuery),
    },
    refreshMatches,
    matchesRefreshing,
  };
}

function factsFromQueries(input: {
  readonly externalClubId: string | undefined;
  readonly profile: GetMyPlayerProfileResponse | undefined;
  readonly recent: GetMyRecentMatchesResponse | undefined;
  readonly gameProfile: GetMyGameProfileResponse | undefined;
  readonly competitions: PlayerHomeFacts["competitions"];
  readonly nextEncounter: PlayerHomeFacts["nextEncounter"];
  readonly pendingInvitations: number;
}): PlayerHomeFacts {
  const selectedClub = input.profile?.externalClubs.find(
    (club) => club.externalClubId === input.externalClubId,
  );
  const gamertag = input.profile?.gameAccounts[0]?.identifier;

  return {
    club: input.externalClubId
      ? {
          kind: "selected",
          id: input.externalClubId,
          name:
            selectedClub?.externalClubName ?? selectedClub?.externalClubId ?? input.externalClubId,
          imageUrl: selectedClub?.imageUrl ?? null,
        }
      : { kind: "none" },
    ea: gamertag ? { kind: "linked", gamertag } : { kind: "unlinked" },
    matches: matchesFromRecent(input.recent),
    competitions: input.competitions,
    nextEncounter: input.nextEncounter,
    pendingInvitations: input.pendingInvitations,
    gameProfile: input.gameProfile?.status === "ready" ? input.gameProfile.profile : null,
  };
}

function matchesFromRecent(
  recent: GetMyRecentMatchesResponse | undefined,
): PlayerHomeFacts["matches"] {
  if (!recent || recent.status === "needs_club" || recent.status === "needs_game_account") {
    return { kind: "unavailable" };
  }
  const last = firstMatch(recent.matches);
  return last ? { kind: "some", last } : { kind: "none" };
}

function firstMatch(
  matches: readonly PlayerRecentProviderMatchDto[],
): PlayerRecentProviderMatchDto | undefined {
  return matches[0];
}

function slotStatus<T>(query: QueryLike<T>): PlayerHomeSlotStatus {
  const retry = () => {
    query.refetch();
  };
  if (query.isPending && query.data === undefined) return { kind: "loading" };
  if (query.isError && query.data === undefined) return { kind: "error", retry };
  if (query.isFetching || query.isError) {
    return { kind: "refreshing", updatedAt: new Date(query.dataUpdatedAt), retry };
  }
  return { kind: "ready" };
}

function combineSlotStatus(queries: readonly QueryLike<unknown>[]): PlayerHomeSlotStatus {
  if (queries.some((query) => query.isPending && query.data === undefined)) {
    return { kind: "loading" };
  }
  const failed = queries.find((query) => query.isError && query.data === undefined);
  if (failed) {
    return {
      kind: "error",
      retry: () => {
        for (const query of queries) {
          if (query.isError) query.refetch();
        }
      },
    };
  }
  const stale = queries.find((query) => query.isFetching || query.isError);
  if (stale) {
    return {
      kind: "refreshing",
      updatedAt: new Date(Math.max(...queries.map((query) => query.dataUpdatedAt))),
      retry: () => {
        for (const query of queries) {
          if (query.isError || query.isFetching) query.refetch();
        }
      },
    };
  }
  return { kind: "ready" };
}

const systemClock: ClockPort = { now: () => new Date() };

/** Wake only at the display boundary, even if Home stays open across kickoff. */
export function useHomeLead(layout: PlayerHomeLayout, clock: ClockPort = systemClock) {
  const snapshot = () => homeLead(layout, clock.now());
  return useSyncExternalStore(
    (notify) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      function schedule() {
        const delay = nextLeadChange(layout, clock.now());
        if (delay === null) return;
        timer = setTimeout(
          () => {
            notify();
            schedule();
          },
          Math.min(delay, MS_PER_DAY),
        );
      }
      schedule();
      return () => clearTimeout(timer);
    },
    snapshot,
    snapshot,
  );
}
