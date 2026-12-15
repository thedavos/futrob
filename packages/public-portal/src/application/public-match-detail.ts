import type { TeamId } from "@futrob/shared-kernel";
import type { PublicFixture, PublicResult } from "../domain/entities/public-competition.ts";
import type { PublicCalendarSourceEntry } from "../domain/ports/public-calendar-reader.port.ts";
import type { PublicTeamIdentity } from "../domain/ports/public-team-directory.port.ts";
import type { PublishedCompetitionSource } from "./resolve-published-competition.ts";
import { toPublicScore } from "./public-score.ts";

type Identities = ReadonlyMap<TeamId, PublicTeamIdentity>;

function sides(entry: PublicCalendarSourceEntry, teams: Identities) {
  const home = teams.get(entry.homeTeamId);
  const away = teams.get(entry.awayTeamId);
  if (!home || !away) return null;
  return {
    home: { name: home.name, crestUrl: home.crestUrl ?? null },
    away: { name: away.name, crestUrl: away.crestUrl ?? null },
  };
}

// Single-match and round reads must produce identical version inputs.
export function publicResultDetail(
  entry: PublicCalendarSourceEntry,
  teams: Identities,
  competition: PublishedCompetitionSource,
): PublicResult | null {
  if (!entry.share || !entry.officialScore?.length) return null;
  const pair = sides(entry, teams);
  if (!pair) return null;
  return {
    ref: entry.share.ref,
    revision: entry.share.revision,
    competitionName: competition.name,
    stageKind: entry.share.stageKind,
    roundNumber: entry.roundNumber,
    ...pair,
    score: toPublicScore(entry.officialScore),
    resultOrigin: entry.resultOrigin ?? null,
  };
}

export function publicFixtureDetail(
  entry: PublicCalendarSourceEntry,
  teams: Identities,
  competition: PublishedCompetitionSource,
  now: Date,
): PublicFixture | null {
  if (!entry.fixture || entry.officialScore || entry.scheduledStartAt.getTime() <= now.getTime())
    return null;
  const pair = sides(entry, teams);
  if (!pair) return null;
  return {
    ref: entry.fixture.ref,
    competitionName: competition.name,
    stageKind: entry.fixture.stageKind,
    roundNumber: entry.roundNumber,
    scheduledStartAt: entry.scheduledStartAt,
    timeZone: competition.timeZone,
    ...pair,
  };
}
