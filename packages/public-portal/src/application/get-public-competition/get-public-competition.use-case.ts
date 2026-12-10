import { err, ok, type ClockPort, type Result, type TeamId } from "@futrob/shared-kernel";
import type { PublicCompetition } from "../../domain/entities/public-competition.ts";
import type { PublicCompetitionNotFound } from "../../domain/errors/public-portal.errors.ts";
import type { PublicCompetitionKey } from "../../domain/public-competition-key.ts";
import type { PublicBracketReaderPort } from "../../domain/ports/public-bracket-reader.port.ts";
import type { PublicCalendarReaderPort } from "../../domain/ports/public-calendar-reader.port.ts";
import type { PublicStandingsReaderPort } from "../../domain/ports/public-standings-reader.port.ts";
import type { PublicTeamDirectoryPort } from "../../domain/ports/public-team-directory.port.ts";
import type { PublishedCompetitionReaderPort } from "../../domain/ports/published-competition-reader.port.ts";
import {
  resolvePublishedCompetition,
  type PublishedCompetitionSource,
} from "../resolve-published-competition.ts";
import { publicCover } from "../public-cover.ts";
import { toPublicCalendarEntries } from "../public-calendar-entries.ts";
import {
  bracketTeamIds,
  computePublicBracketChampionName,
  computePublicCompetitionProgress,
  computePublicStandingsChampionName,
  hasBracketFormat,
  projectPublicBracket,
  projectPublicStandings,
} from "../public-competition-hero.ts";

export interface GetPublicCompetitionDependencies {
  readonly competitions: PublishedCompetitionReaderPort;
  readonly calendar?: PublicCalendarReaderPort;
  readonly standings?: PublicStandingsReaderPort;
  readonly bracket?: PublicBracketReaderPort;
  readonly teams?: PublicTeamDirectoryPort;
  readonly clock?: ClockPort;
}

export class GetPublicCompetitionUseCase {
  private readonly deps: GetPublicCompetitionDependencies;

  constructor(deps: PublishedCompetitionReaderPort | GetPublicCompetitionDependencies) {
    this.deps = "competitions" in deps ? deps : { competitions: deps };
  }

  async execute(input: {
    readonly key: PublicCompetitionKey;
    readonly includeProgress?: boolean;
    readonly includeChampion?: boolean;
  }): Promise<Result<PublicCompetition, PublicCompetitionNotFound>> {
    const resolved = await resolvePublishedCompetition(this.deps.competitions, input.key);
    if (!resolved.isOk()) return err(resolved.error);
    const { scope } = resolved.value;
    const base = toPublicCompetition(resolved.value);

    const needProgress = Boolean(input.includeProgress);
    const needChampion = Boolean(input.includeChampion);
    if (!needProgress && !needChampion) {
      return ok(base);
    }

    const needFinishedBracket =
      needChampion && base.status === "finished" && hasBracketFormat(base.format);
    const needFinishedStandings =
      needChampion && base.status === "finished" && !hasBracketFormat(base.format);

    const [calendarSource, bracketSource, standingsSource] = await Promise.all([
      needProgress && this.deps.calendar ? this.deps.calendar.list(scope) : Promise.resolve(null),
      needFinishedBracket && this.deps.bracket
        ? this.deps.bracket.read(scope)
        : Promise.resolve(null),
      needFinishedStandings && this.deps.standings
        ? this.deps.standings.read(scope)
        : Promise.resolve(null),
    ]);

    const teamIds: TeamId[] = [];
    if (calendarSource) {
      for (const entry of calendarSource) {
        teamIds.push(entry.homeTeamId, entry.awayTeamId);
      }
    }
    if (bracketSource) {
      teamIds.push(...bracketTeamIds(bracketSource));
    }
    if (standingsSource) {
      for (const table of standingsSource.tables) {
        for (const row of table.rows) teamIds.push(row.teamId);
      }
    }

    const teams =
      teamIds.length > 0 && this.deps.teams
        ? await this.deps.teams.identitiesOf(scope, teamIds)
        : new Map();
    const now = this.deps.clock ? this.deps.clock.now() : new Date(0);

    const progress = needProgress
      ? calendarSource
        ? computePublicCompetitionProgress(
            toPublicCalendarEntries(calendarSource, teams, now),
            base.status,
          )
        : null
      : undefined;

    let championName: string | null | undefined;
    if (needChampion) {
      if (base.status !== "finished") {
        championName = null;
      } else if (needFinishedBracket) {
        championName = computePublicBracketChampionName(
          projectPublicBracket(bracketSource, teams, now),
        );
      } else {
        championName = computePublicStandingsChampionName(
          projectPublicStandings(standingsSource, teams),
        );
      }
    }

    const competition: PublicCompetition =
      progress !== undefined && championName !== undefined
        ? { ...base, progress, championName }
        : progress !== undefined
          ? { ...base, progress }
          : championName !== undefined
            ? { ...base, championName }
            : base;

    return ok(competition);
  }
}

/** Field-by-field allowlist: the source is never spread, so its new fields stay private. */
export function toPublicCompetition(source: PublishedCompetitionSource): PublicCompetition {
  return {
    name: source.name,
    status: source.status,
    format: source.format,
    platform: source.platform,
    gameEdition: source.gameEdition,
    region: source.region,
    timeZone: source.timeZone,
    startsOn: source.startsOn,
    endsOn: source.endsOn,
    approvedTeamCount: source.approvedTeamCount,
    ...publicCover(source.cover),
  };
}
