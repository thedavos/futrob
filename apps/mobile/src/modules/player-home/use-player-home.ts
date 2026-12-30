import { useQuery, useQueryClient } from "@tanstack/react-query";
import { resolvePersonalExternalClubId } from "@futrob/sdk";
import { isUnauthorized } from "@/modules/api/futrob-client";
import { playerProfileQuery } from "@/modules/player-space/player-space-data";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";
import { loadPlayerHome } from "./load-player-home";
import type { PlayerHomeSnapshot } from "./player-home-model";

type PlayerHomeLoad = {
  readonly snapshot: PlayerHomeSnapshot | null;
  readonly loading: boolean;
  readonly failed: boolean;
  readonly initialClub?: string;
  readonly unauthorized: boolean;
  readonly retry: () => void;
};

/**
 * Loads the six-source snapshot for one club. Without a club, the profile is read first and the
 * preferred club (if still associated) or the first association is handed to the caller as
 * `initialClub`, so the snapshot loads once, for that club. A retry keeps the current snapshot on screen until the next one settles; a club
 * change never presents the previous club's data.
 */
export function usePlayerHome(
  externalClubId: string | undefined,
  preferredClubId?: string,
): PlayerHomeLoad {
  const generation = useSessionGeneration();
  const client = useQueryClient();
  const profile = playerProfileQuery(generation);
  const profileQuery = useQuery({ ...profile, enabled: externalClubId === undefined });
  const defaultClub = resolvePersonalExternalClubId(
    preferredClubId,
    profileQuery.data?.externalClubs.map((club) => club.externalClubId) ?? [],
  );
  const homeQuery = useQuery({
    queryKey: mobileQueryKeys.playerHome(generation, externalClubId),
    queryFn: ({ signal }) =>
      loadPlayerHome({
        externalClubId,
        signal,
        // Reuse bootstrap and ongoing reads for the current session only.
        loadProfile: () => client.fetchQuery(profile),
      }),
    enabled:
      externalClubId !== undefined ||
      (profileQuery.isFetched && defaultClub === undefined && !isUnauthorized(profileQuery.error)),
    retry: false,
  });

  const error = profileQuery.error ?? homeQuery.error;
  const snapshot =
    homeQuery.data?.externalClubId === externalClubId ? (homeQuery.data ?? null) : null;
  const loading = profileQuery.isFetching || homeQuery.isFetching;
  return {
    snapshot,
    loading,
    failed: homeQuery.isError && !snapshot && !isUnauthorized(error),
    initialClub: externalClubId === undefined ? defaultClub : undefined,
    unauthorized: isUnauthorized(error),
    retry: () => {
      void profileQuery.refetch();
      void homeQuery.refetch();
    },
  };
}
