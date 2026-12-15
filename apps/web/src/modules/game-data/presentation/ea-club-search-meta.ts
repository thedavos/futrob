import { EA_SEARCH_PLATFORM_OPTIONS } from "@futrob/api-contracts";

/** Hard cap on clubs shown after an EA Clubs search. */
export const MAX_EXTERNAL_CLUB_SEARCH_RESULTS = 3;

export const eaSearchPlatforms = EA_SEARCH_PLATFORM_OPTIONS;

export function eaPlatformLabel(platform: string): string {
  return eaSearchPlatforms.find((option) => option.value === platform)?.label ?? platform;
}
