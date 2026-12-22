import { DEFAULT_GAME_EDITION } from "@futrob/api-contracts";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { GetClubQueryInput, SearchClubsQueryInput } from "@futrob/api-contracts";
import { SEMI_STATIC_STALE_TIME_MS } from "@/shared/presentation/query/create-query-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { gameDataBrowserClient } from "./game-data-browser-client.ts";

export type SearchClubsMutationInput = SearchClubsQueryInput & {
  readonly signal?: AbortSignal;
};

export function useSearchClubsMutation() {
  return useMutation({
    mutationFn: async ({ signal, ...input }: SearchClubsMutationInput) => {
      const result = await gameDataBrowserClient.searchClubs(input, { signal });
      if (!result.isOk()) {
        throw result.error;
      }
      return result.value;
    },
  });
}

/** Signed-out landing search; a mutation because each submit is an explicit, rate-limited request. */
export function usePublicSearchClubsMutation() {
  return useMutation({
    mutationFn: async ({ signal, ...input }: SearchClubsMutationInput) => {
      const result = await gameDataBrowserClient.searchClubsAnonymously(input, { signal });
      if (!result.isOk()) {
        throw result.error;
      }
      return result.value;
    },
  });
}

/** Interactive debounced club search query forwarding TanStack Query's AbortSignal to HTTP. */
export function useSearchClubsQuery(
  input: SearchClubsQueryInput,
  options?: { readonly enabled?: boolean },
) {
  const query = input.query.trim();
  const providerKey = input.providerKey ?? "ea-clubs";
  const platform = input.platform ?? "common-gen5";
  const gameEdition = input.gameEdition ?? DEFAULT_GAME_EDITION;

  return useQuery({
    queryKey: queryKeys.gameData.clubSearch({
      query,
      providerKey,
      platform,
      gameEdition,
    }),
    queryFn: async ({ signal }) => {
      const result = await gameDataBrowserClient.searchClubs(
        {
          query,
          providerKey,
          platform,
          gameEdition,
        },
        { signal },
      );
      if (!result.isOk()) {
        throw result.error;
      }
      return result.value;
    },
    enabled: Boolean(query) && (options?.enabled ?? true),
    staleTime: SEMI_STATIC_STALE_TIME_MS,
    retry: false,
  });
}

export function useClubQuery(
  externalClubId: string | null | undefined,
  input: GetClubQueryInput,
  options?: { readonly enabled?: boolean },
) {
  const id = externalClubId?.trim() ?? "";
  const providerKey = input.providerKey ?? "ea-clubs";
  const platform = input.platform ?? "common-gen5";
  const gameEdition = input.gameEdition ?? DEFAULT_GAME_EDITION;

  return useQuery({
    queryKey: queryKeys.gameData.club({
      externalClubId: id,
      providerKey,
      platform,
      gameEdition,
    }),
    queryFn: async ({ signal }) => {
      const result = await gameDataBrowserClient.getClub(
        id,
        {
          providerKey,
          platform,
          gameEdition,
        },
        { signal },
      );
      if (!result.isOk()) {
        throw result.error;
      }
      return result.value;
    },
    enabled: Boolean(id) && (options?.enabled ?? true),
    staleTime: SEMI_STATIC_STALE_TIME_MS,
  });
}
