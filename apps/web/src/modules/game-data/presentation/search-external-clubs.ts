import type { EaSearchPlatform, ExternalClubDto } from "@futrob/api-contracts";
import { gameDataBrowserClient } from "./game-data-browser-client.ts";

export type ExternalClubSearchInput = {
  readonly query: string;
  readonly platform: EaSearchPlatform;
  readonly gameEdition: string;
};

export type ExternalClubSearchFn = (
  input: ExternalClubSearchInput,
  options?: { readonly signal?: AbortSignal },
) => Promise<readonly ExternalClubDto[]>;

export async function searchExternalClubs(
  input: ExternalClubSearchInput,
  options?: { readonly signal?: AbortSignal },
): Promise<readonly ExternalClubDto[]> {
  const result = await gameDataBrowserClient.searchClubs(input, options);
  if (!result.isOk()) throw result.error;
  return result.value.clubs;
}
