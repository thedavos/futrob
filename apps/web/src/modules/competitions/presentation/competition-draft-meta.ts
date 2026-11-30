import type {
  CompetitionFormatDto,
  CompetitionRegionDto,
  GamePlatformDto,
} from "@futrob/api-contracts";
import { GAME_PLATFORM } from "@futrob/shared-kernel";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { timeZoneOptions } from "@/shared/presentation/time-zone-options.ts";
import { competitionRegionLabel } from "./competition-labels.ts";

const REGIONS: readonly CompetitionRegionDto[] = [
  "america",
  "south-america",
  "north-central-america",
  "europe",
  "africa",
  "asia",
  "middle-east",
  "oceania",
];

const FORMATS: readonly CompetitionFormatDto[] = [
  "league",
  "knockout",
  "groups-knockout",
  "league-playoffs",
  "swiss",
];

export type CompetitionSelectOption<T extends string> = {
  readonly value: T;
  readonly label: string;
};

export function competitionRegionOptions(
  t: Translator,
): readonly CompetitionSelectOption<CompetitionRegionDto>[] {
  return REGIONS.map((value) => ({ value, label: competitionRegionLabel(value, t) }));
}

/** The setup and create forms name formats the way the published rules do. */
export function competitionDraftFormatLabel(format: CompetitionFormatDto, t: Translator): string {
  return t(`competitionRules.format.${format}`);
}

export function competitionFormatOptions(
  t: Translator,
): readonly CompetitionSelectOption<CompetitionFormatDto>[] {
  return FORMATS.map((value) => ({ value, label: competitionDraftFormatLabel(value, t) }));
}

export const competitionTimeZones = timeZoneOptions;

export function competitionPlatformLabel(platform: GamePlatformDto): string {
  return {
    [GAME_PLATFORM.PLAYSTATION]: "PlayStation",
    [GAME_PLATFORM.XBOX]: "Xbox",
    [GAME_PLATFORM.PC]: "PC",
    [GAME_PLATFORM.NINTENDO_SWITCH_1]: "Nintendo Switch 1",
    [GAME_PLATFORM.NINTENDO_SWITCH_2]: "Nintendo Switch 2",
  }[platform];
}
