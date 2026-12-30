import type { CompetitionScope } from "@/modules/competition/competition-queries";
import { DEFAULT_GAME_EDITION } from "@futrob/api-contracts";
import { useMemo } from "react";
import {
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import type {
  AssociateMyPlayerExternalClubRequest,
  MyEntryInvitationDto,
  PlayerGameAccountInputDto,
} from "@futrob/api-contracts";
import { FutrobApiError, resolvePersonalExternalClubId } from "@futrob/sdk";
import { getFutrobClient } from "@/modules/api/futrob-client";
import { getSessionGeneration, type SessionGeneration } from "@/modules/identity/session-store";
import {
  rememberPersonalClub,
  useRememberedPersonalClub,
} from "@/modules/navigation/personal-club";
import { SEMI_STATIC_STALE_TIME_MS } from "@/modules/query/create-query-client";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { useRefreshStaleOnReturn } from "@/modules/query/use-refresh-stale-on-return";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";

export function isNotFound(error: Error | null): boolean {
  return error instanceof FutrobApiError && error.status === 404;
}

export function playerProfileQuery(generation: SessionGeneration) {
  return queryOptions({
    queryKey: mobileQueryKeys.playerProfile(generation),
    queryFn: ({ signal }) => getFutrobClient().players.getProfile({ signal }),
    staleTime: SEMI_STATIC_STALE_TIME_MS,
    retry: false,
  });
}

export function usePlayerProfile(refresh = false) {
  const generation = useSessionGeneration();
  return useQuery({
    ...playerProfileQuery(generation),
    refetchOnMount: refresh ? "always" : true,
  });
}

/**
 * The personal space's club: the one this session chose, if still associated, else the first
 * association (as web). `undefined` until the profile loads, or when there is no club.
 */
export function usePersonalClub(refresh = false) {
  const profile = usePlayerProfile(refresh);
  const remembered = useRememberedPersonalClub();
  const clubs = profile.data?.externalClubs ?? [];
  const clubId = resolvePersonalExternalClubId(
    remembered,
    clubs.map((club) => club.externalClubId),
  );
  return { profile, clubs, clubId, club: clubs.find((club) => club.externalClubId === clubId) };
}

export function useRecentMatches(externalClubId: string | undefined) {
  const generation = useSessionGeneration();
  return useQuery({
    queryKey: mobileQueryKeys.playerSpace(generation, "recent-matches", externalClubId),
    queryFn: ({ signal }) =>
      getFutrobClient().statistics.getMyRecentMatches({ externalClubId }, { signal }),
    enabled: externalClubId !== undefined,
    retry: false,
  });
}

export function useRecentMatch(
  input: {
    providerKey: "ea-clubs" | "manual" | "screenshot-ocr";
    externalMatchId: string;
    externalClubId: string | undefined;
  },
  enabled: boolean,
) {
  const generation = useSessionGeneration();
  return useQuery({
    queryKey: mobileQueryKeys.playerSpace(
      generation,
      "recent-match",
      input.providerKey,
      input.externalMatchId,
      input.externalClubId,
    ),
    queryFn: ({ signal }) => getFutrobClient().statistics.getMyRecentMatch(input, { signal }),
    enabled,
    retry: false,
  });
}

export function useMyCompetition({ organizationId, competitionId }: CompetitionScope) {
  const mine = useMyCompetitions();
  return mine.data?.competitions.find(
    ({ competition }) =>
      competition.id === competitionId && competition.organizationId === organizationId,
  )?.competition;
}

export function useMyCompetitions() {
  const generation = useSessionGeneration();
  return useQuery({
    queryKey: mobileQueryKeys.playerSpace(generation, "my-competitions"),
    queryFn: ({ signal }) => getFutrobClient().competitions.listMine({ signal }),
    retry: false,
  });
}

/** Explore pages are cursor-addressed; the first page has no cursor. */
const FIRST_EXPLORE_PAGE: string | undefined = undefined;

export function useExploreCompetitions(query: string) {
  const generation = useSessionGeneration();
  useRefreshStaleOnReturn(
    useMemo(() => mobileQueryKeys.playerSpace(generation, "explore"), [generation]),
  );
  return useInfiniteQuery({
    queryKey: mobileQueryKeys.playerSpace(generation, "explore", query),
    queryFn: ({ signal, pageParam }) =>
      getFutrobClient().competitions.explore(
        { q: query || undefined, cursor: pageParam, limit: 24 },
        { signal },
      ),
    initialPageParam: FIRST_EXPLORE_PAGE,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    staleTime: SEMI_STATIC_STALE_TIME_MS,
    retry: false,
  });
}

export function useExploreCompetition(competitionId: string) {
  const generation = useSessionGeneration();
  useRefreshStaleOnReturn(
    useMemo(
      () => mobileQueryKeys.playerSpace(generation, "explore-competition", competitionId),
      [generation, competitionId],
    ),
  );
  return useQuery({
    queryKey: mobileQueryKeys.playerSpace(generation, "explore-competition", competitionId),
    queryFn: ({ signal }) => getFutrobClient().competitions.getExplore(competitionId, { signal }),
    staleTime: SEMI_STATIC_STALE_TIME_MS,
    retry: false,
  });
}

export function useClubSearch(search: { query: string; platform: string } | null) {
  const generation = useSessionGeneration();
  return useQuery({
    queryKey: mobileQueryKeys.playerSpace(
      generation,
      "club-search",
      search?.query,
      search?.platform,
    ),
    queryFn: ({ signal }) =>
      getFutrobClient().gameData.clubs.search(
        { query: search!.query, platform: search!.platform, gameEdition: DEFAULT_GAME_EDITION },
        { signal },
      ),
    enabled: search !== null && search.query.length > 0,
    staleTime: SEMI_STATIC_STALE_TIME_MS,
    retry: false,
  });
}

/** Game data changed: every view built from the profile reads it again. */
function invalidateGameData(client: QueryClient, generation: SessionGeneration) {
  return Promise.all([
    client.invalidateQueries({ queryKey: mobileQueryKeys.playerProfile(generation) }),
    client.invalidateQueries({ queryKey: mobileQueryKeys.workspaceOptions(generation) }),
    client.invalidateQueries({ queryKey: mobileQueryKeys.playerHomeAll(generation) }),
    client.invalidateQueries({ queryKey: mobileQueryKeys.playerSpace(generation) }),
  ]);
}

export function useSaveGameAccount() {
  const client = useQueryClient();
  return useMutation({
    onMutate: getSessionGeneration,
    mutationFn: ({
      accountId,
      input,
    }: {
      accountId: string | undefined;
      input: PlayerGameAccountInputDto;
    }) =>
      accountId === undefined
        ? getFutrobClient().players.addGameAccount(input)
        : getFutrobClient().players.updateGameAccount(accountId, {
            identifier: input.identifier,
            platform: input.platform,
            gameEdition: input.gameEdition,
          }),
    onSuccess: (_, __, generation) => {
      if (generation === getSessionGeneration()) return invalidateGameData(client, generation);
    },
  });
}

export function useAssociateClub() {
  const client = useQueryClient();
  return useMutation({
    onMutate: getSessionGeneration,
    mutationFn: (input: AssociateMyPlayerExternalClubRequest) =>
      getFutrobClient().players.associateExternalClub(input),
    onSuccess: async (result, _, generation) => {
      if (getSessionGeneration() !== generation) return;
      rememberPersonalClub(result.externalClub.externalClubId);
      await invalidateGameData(client, generation);
    },
  });
}

export function useNextEncounter(enabled: boolean) {
  const generation = useSessionGeneration();
  return useQuery({
    queryKey: mobileQueryKeys.playerSpace(generation, "next-encounter"),
    queryFn: ({ signal }) => getFutrobClient().players.getNextEncounter({ signal }),
    enabled,
    retry: false,
  });
}

export function useRosterInvitations() {
  const generation = useSessionGeneration();
  return useQuery({
    queryKey: mobileQueryKeys.playerSpace(generation, "roster-invitations"),
    queryFn: ({ signal }) => getFutrobClient().teams.rosterInvitations.listMine({ signal }),
  });
}

/** The API keeps an unanswered invitation as pending after its deadline; here it is over. */
function withExpiry(invitation: MyEntryInvitationDto) {
  const { expiresAt, status } = invitation;
  const expired =
    status === "pending" && expiresAt !== null && new Date(expiresAt).getTime() <= Date.now();
  return { ...invitation, status: expired ? ("expired" as const) : status };
}

export function useEntryInvitations() {
  const generation = useSessionGeneration();
  return useQuery({
    queryKey: mobileQueryKeys.playerSpace(generation, "entry-invitations"),
    queryFn: ({ signal }) => getFutrobClient().entryInvitations.listMine({ signal }),
    select: (data) => ({ invitations: data.invitations.map(withExpiry) }),
  });
}
