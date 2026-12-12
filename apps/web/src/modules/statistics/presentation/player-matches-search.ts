import { z } from "zod";
import type { PlayerRecentProviderMatchDto } from "@futrob/api-contracts";
import { compareTime } from "@futrob/shared-kernel";
import { MATCH_SORT_ORDERS, PLAYER_MATCHES_VIEWS } from "./player-match-view.ts";
import {
  calendarRangeToInstantPeriod,
  playerStatisticsSearchSchema,
} from "./player-profile/player-statistics-period.ts";

export const playerMatchesSearchSchema = playerStatisticsSearchSchema.extend({
  view: z.preprocess(
    (value) => (value === "recent" ? "all" : value),
    z.enum(PLAYER_MATCHES_VIEWS).optional(),
  ),
  sort: z.enum(MATCH_SORT_ORDERS).optional(),
});

export type PlayerMatchesSearch = z.infer<typeof playerMatchesSearchSchema>;
export type PlayerMatchContext = Pick<PlayerMatchesSearch, "club" | "from" | "to">;

export function normalizePlayerMatchesSearch(search: PlayerMatchesSearch) {
  const { club, from, to } = search;
  const range = from && to ? { from, to } : undefined;
  const validRange = range && calendarRangeToInstantPeriod(range) ? range : undefined;
  return {
    view: search.view ?? "all",
    sort: search.sort ?? "newest",
    club,
    from: validRange?.from,
    to: validRange?.to,
  };
}

export type NormalizedPlayerMatchesSearch = ReturnType<typeof normalizePlayerMatchesSearch>;

export function matchesInPeriod(
  matches: readonly PlayerRecentProviderMatchDto[],
  { from, to }: PlayerMatchContext,
) {
  const period = from && to ? calendarRangeToInstantPeriod({ from, to }) : null;
  if (!period) return matches;
  return matches.filter(({ match }) => {
    const instant = new Date(match.occurredAt);
    return compareTime(instant, period.from) >= 0 && compareTime(instant, period.to) < 0;
  });
}
