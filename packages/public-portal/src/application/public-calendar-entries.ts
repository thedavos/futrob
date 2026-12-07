import { compareTime, type TeamId } from "@futrob/shared-kernel";
import type {
  PublicCalendarEntry,
  PublicEncounterStatus,
} from "../domain/entities/public-competition.ts";
import type { PublicCalendarSourceEntry } from "../domain/ports/public-calendar-reader.port.ts";
import type { PublicTeamIdentity } from "../domain/ports/public-team-directory.port.ts";
import { toPublicScore } from "./public-score.ts";

/**
 * Calendar entries with both teams publicly named, earliest first. Of a result only the approved
 * goals per match and its administrative origin are kept.
 */
export function toPublicCalendarEntries(
  source: readonly PublicCalendarSourceEntry[],
  teams: ReadonlyMap<TeamId, PublicTeamIdentity>,
  now: Date,
): PublicCalendarEntry[] {
  const entries = source.flatMap((entry): PublicCalendarEntry[] => {
    const home = teams.get(entry.homeTeamId);
    const away = teams.get(entry.awayTeamId);
    if (home === undefined || away === undefined) return [];
    const status: PublicEncounterStatus = entry.officialScore
      ? "official"
      : entry.scheduledStartAt.getTime() <= now.getTime()
        ? "awaiting_result"
        : "scheduled";
    return [
      {
        roundNumber: entry.roundNumber,
        scheduledStartAt: entry.scheduledStartAt,
        homeTeamName: home.name,
        awayTeamName: away.name,
        status,
        score: entry.officialScore ? toPublicScore(entry.officialScore) : null,
        resultOrigin: status === "official" ? (entry.resultOrigin ?? null) : null,
      },
    ];
  });
  return entries.sort(
    (a, b) => compareTime(a.scheduledStartAt, b.scheduledStartAt) || a.roundNumber - b.roundNumber,
  );
}
