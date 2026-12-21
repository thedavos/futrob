import type { CoverSelection } from "./competition-profile-fields-value.ts";
import type { CompetitionCoverDto, CompetitionCoverPresetDto } from "@futrob/api-contracts";
import type { ParameterlessMessageKey } from "@/shared/presentation/i18n/catalogs.ts";
import trophyAmistososUrl from "@/assets/trophy-amistosos.webp";
import trophyCupUrl from "@/assets/trophy-cup.webp";
import trophyGroupsUrl from "@/assets/trophy-groups.webp";
import trophyLeagueUrl from "@/assets/trophy-league.webp";
import trophyLightningUrl from "@/assets/trophy-lightning.webp";
import trophyPlayoffsUrl from "@/assets/trophy-playoffs.webp";
import trophyPreSeasonUrl from "@/assets/trophy-pre-season.webp";
import trophySupercupUrl from "@/assets/trophy-supercup.webp";
import trophyUrl from "@/assets/trophy.webp";

/** Preset id → bundled `trophy-*` illustration, in picker order. */
export const COMPETITION_COVER_ASSETS = {
  cup: { src: trophyCupUrl, labelKey: "competitions.cover.cup" },
  league: { src: trophyLeagueUrl, labelKey: "competitions.cover.league" },
  groups: { src: trophyGroupsUrl, labelKey: "competitions.cover.groups" },
  playoffs: { src: trophyPlayoffsUrl, labelKey: "competitions.cover.playoffs" },
  supercup: { src: trophySupercupUrl, labelKey: "competitions.cover.supercup" },
  lightning: { src: trophyLightningUrl, labelKey: "competitions.cover.lightning" },
  "pre-season": { src: trophyPreSeasonUrl, labelKey: "competitions.cover.preSeason" },
  friendlies: { src: trophyAmistososUrl, labelKey: "competitions.cover.friendlies" },
  classic: { src: trophyUrl, labelKey: "competitions.cover.classic" },
} as const satisfies Record<
  CompetitionCoverPresetDto,
  { readonly src: string; readonly labelKey: ParameterlessMessageKey }
>;

/** Picker order: the default first, then the formats organizers reach for most. */
export const COMPETITION_COVER_PICKER_ORDER = [
  "cup",
  "league",
  "groups",
  "playoffs",
  "supercup",
  "lightning",
  "pre-season",
  "friendlies",
  "classic",
] as const satisfies readonly CompetitionCoverPresetDto[];

export function competitionCoverSrc(cover: CompetitionCoverDto): string {
  return cover.kind === "preset"
    ? COMPETITION_COVER_ASSETS[cover.preset].src
    : `/media/${cover.key}`;
}

export function collapsedPresets(
  cover: CoverSelection,
  count: number,
): readonly CompetitionCoverPresetDto[] {
  const first = COMPETITION_COVER_PICKER_ORDER.slice(0, count);
  if (cover.kind !== "preset" || first.includes(cover.preset)) return first;
  return [cover.preset, ...first.filter((preset) => preset !== cover.preset)].slice(0, count);
}
