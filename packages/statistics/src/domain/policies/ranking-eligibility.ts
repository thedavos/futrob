import {
  DEFAULT_RANKING_ELIGIBILITY,
  type RankingEligibilityConfig,
} from "../entities/ranking-snapshot.ts";

export function isEligibleForRanking(input: {
  readonly matchesPlayed: number;
  readonly playerMinutes: number;
  readonly teamMinutes: number;
  readonly eligibility?: RankingEligibilityConfig;
}): boolean {
  const eligibility = input.eligibility ?? DEFAULT_RANKING_ELIGIBILITY;
  if (input.matchesPlayed >= eligibility.minimumMatches) return true;
  if (input.teamMinutes <= 0) return false;
  return input.playerMinutes / input.teamMinutes >= eligibility.minimumTeamMinutesRatio;
}
