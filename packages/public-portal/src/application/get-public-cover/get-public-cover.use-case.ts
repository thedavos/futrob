import { publicChampion } from "../public-champion.ts";
import { err, ok, type ClockPort, type Result, type TeamId } from "@futrob/shared-kernel";
import type {
  PublicCover,
  PublicRanking,
  PublicRankingKind,
  PublicRankingRow,
} from "../../domain/entities/public-competition.ts";
import type { PublicCompetitionNotFound } from "../../domain/errors/public-portal.errors.ts";
import type { PublicCompetitionKey } from "../../domain/public-competition-key.ts";
import type { PublicBracketReaderPort } from "../../domain/ports/public-bracket-reader.port.ts";
import type { PublicCalendarReaderPort } from "../../domain/ports/public-calendar-reader.port.ts";
import type {
  PublicPlayerDirectoryPort,
  PublicRankingSource,
  PublicRankingsReaderPort,
} from "../../domain/ports/public-rankings-reader.port.ts";
import type { PublicStandingsReaderPort } from "../../domain/ports/public-standings-reader.port.ts";
import type {
  PublicTeamDirectoryPort,
  PublicTeamIdentity,
} from "../../domain/ports/public-team-directory.port.ts";
import type { PublishedCompetitionReaderPort } from "../../domain/ports/published-competition-reader.port.ts";
import { toPublicCompetition } from "../get-public-competition/get-public-competition.use-case.ts";
import { toPublicCalendarEntries } from "../public-calendar-entries.ts";
import {
  bracketTeamIds,
  computePublicCompetitionProgress,
  hasBracketFormat,
  projectPublicStandings,
} from "../public-competition-hero.ts";
import { resolvePublishedCompetition } from "../resolve-published-competition.ts";

/** Cover only needs the leader per category; capping keeps the payload bounded. */
const COVER_RANKING_ROW_LIMIT = 5;

export interface GetPublicCoverDependencies {
  readonly competitions: PublishedCompetitionReaderPort;
  readonly standings: PublicStandingsReaderPort;
  readonly calendar: PublicCalendarReaderPort;
  readonly bracket: PublicBracketReaderPort;
  readonly rankings: PublicRankingsReaderPort;
  readonly players: PublicPlayerDirectoryPort;
  readonly teams: PublicTeamDirectoryPort;
  readonly clock: ClockPort;
}

export class GetPublicCoverUseCase {
  constructor(private readonly deps: GetPublicCoverDependencies) {}

  /**
   * Single-gate composite read for the public competition cover page (ADR-0024, #406).
   * Enforces publication once, batches team and player identity resolution across every slice,
   * and projects strictly through the public allowlist entities.
   */
  async execute(input: {
    readonly key: PublicCompetitionKey;
    readonly graphics?: boolean;
  }): Promise<Result<PublicCover, PublicCompetitionNotFound>> {
    const resolved = await resolvePublishedCompetition(this.deps.competitions, input.key);
    if (!resolved.isOk()) return err(resolved.error);
    const { scope } = resolved.value;
    const base = toPublicCompetition(resolved.value);
    const needBracket = base.status === "finished" && hasBracketFormat(base.format);

    const [
      standingsSource,
      calendarSource,
      scorerSource,
      assisterSource,
      ratingSource,
      bracketSource,
    ] = await Promise.all([
      this.deps.standings.read(scope),
      this.deps.calendar.list(scope),
      this.deps.rankings.read(scope, "scorer"),
      this.deps.rankings.read(scope, "assister"),
      this.deps.rankings.read(scope, "rating"),
      needBracket ? this.deps.bracket.read(scope) : Promise.resolve(null),
    ]);

    const allTeamIds: TeamId[] = [];
    if (standingsSource) {
      for (const table of standingsSource.tables) {
        for (const row of table.rows) allTeamIds.push(row.teamId);
      }
    }
    for (const entry of calendarSource) {
      allTeamIds.push(entry.homeTeamId, entry.awayTeamId);
    }
    for (const source of [scorerSource, assisterSource, ratingSource]) {
      if (!source) continue;
      for (const row of source.rows) {
        if (row.teamId) allTeamIds.push(row.teamId);
      }
    }
    if (bracketSource) {
      allTeamIds.push(...bracketTeamIds(bracketSource));
    }

    const rankingPlayerQueries = [scorerSource, assisterSource, ratingSource].flatMap((source) =>
      source
        ? source.rows.map((row) => ({
            playerProfileId: row.playerProfileId,
            teamId: row.teamId,
          }))
        : [],
    );

    const [teams, players] = await Promise.all([
      allTeamIds.length > 0 ? this.deps.teams.identitiesOf(scope, allTeamIds) : new Map(),
      rankingPlayerQueries.length > 0
        ? this.deps.players.namesOf(scope, rankingPlayerQueries)
        : new Map<string, string>(),
    ]);

    const now = this.deps.clock.now();
    const standings = projectPublicStandings(standingsSource, teams);
    const calendarEntries = toPublicCalendarEntries(calendarSource, teams, now);
    const progress = computePublicCompetitionProgress(calendarEntries, base.status);
    const champion = await publicChampion({
      source: resolved.value,
      standings: standingsSource,
      bracket: bracketSource,
      calendar: calendarSource,
      teams,
      directory: this.deps.teams,
      graphics: !!input.graphics,
    });

    return ok({
      competition: {
        ...base,
        progress,
        ...champion,
      },
      standings,
      calendar: {
        timeZone: base.timeZone,
        entries: calendarEntries,
      },
      rankings: {
        scorer: projectCoverRanking("scorer", scorerSource, players, teams),
        assister: projectCoverRanking("assister", assisterSource, players, teams),
        rating: projectCoverRanking("rating", ratingSource, players, teams),
      },
    });
  }
}

function projectCoverRanking(
  kind: PublicRankingKind,
  source: PublicRankingSource | null,
  players: ReadonlyMap<string, string>,
  teams: ReadonlyMap<TeamId, PublicTeamIdentity>,
): PublicRanking {
  if (!source) return { kind, rows: [], updatedAt: null };
  const rows: PublicRankingRow[] = [];
  for (const row of source.rows) {
    const playerName = players.get(row.playerProfileId);
    if (playerName === undefined) continue;
    rows.push({
      position: row.position,
      playerName,
      teamName: row.teamId ? (teams.get(row.teamId)?.name ?? null) : null,
      value: row.value,
      matchesPlayed: row.matchesPlayed,
    });
    if (rows.length >= COVER_RANKING_ROW_LIMIT) break;
  }
  return {
    kind,
    updatedAt: source.updatedAt,
    rows,
  };
}
