import { err, ok, type ClockPort, type Result } from "@futrob/shared-kernel";
import type {
  PublicTeamProfile,
  PublicTeamStanding,
} from "../../domain/entities/public-competition.ts";
import {
  PublicTeamNotFound,
  type PublicCompetitionNotFound,
} from "../../domain/errors/public-portal.errors.ts";
import type { PublicCompetitionKey } from "../../domain/public-competition-key.ts";
import type { PublicCalendarReaderPort } from "../../domain/ports/public-calendar-reader.port.ts";
import type { PublicPlayerDirectoryPort } from "../../domain/ports/public-rankings-reader.port.ts";
import type { PublicStandingsReaderPort } from "../../domain/ports/public-standings-reader.port.ts";
import type { PublicTeamDirectoryPort } from "../../domain/ports/public-team-directory.port.ts";
import type { PublishedCompetitionReaderPort } from "../../domain/ports/published-competition-reader.port.ts";
import { resolvePublishedCompetition } from "../resolve-published-competition.ts";
import { toPublicCalendarEntries } from "../public-calendar-entries.ts";
import { toPublicStandingRow } from "../public-standing-row.ts";

export interface GetPublicTeamDependencies {
  readonly competitions: PublishedCompetitionReaderPort;
  readonly teams: PublicTeamDirectoryPort;
  readonly calendar: PublicCalendarReaderPort;
  readonly standings: PublicStandingsReaderPort;
  readonly players: PublicPlayerDirectoryPort;
  readonly clock: ClockPort;
}

const collator = new Intl.Collator("es", { sensitivity: "base" });

export class GetPublicTeamUseCase {
  constructor(private readonly deps: GetPublicTeamDependencies) {}

  /**
   * The public page of one team of a published competition, by its competition-scoped
   * reference: crest, declared game accounts, approved results and official table rows.
   */
  async execute(input: {
    readonly key: PublicCompetitionKey;
    readonly teamRef: string;
  }): Promise<Result<PublicTeamProfile, PublicCompetitionNotFound | PublicTeamNotFound>> {
    const resolved = await resolvePublishedCompetition(this.deps.competitions, input.key);
    if (!resolved.isOk()) return err(resolved.error);
    const { scope } = resolved.value;

    const team = await this.deps.teams.findByRef(scope, input.teamRef);
    if (!team) {
      return err(
        new PublicTeamNotFound({
          code: "public_portal.team_not_found",
          message: "Team is not part of this competition",
        }),
      );
    }

    const [calendar, snapshot, roster, crestUrl] = await Promise.all([
      this.deps.calendar.list(scope),
      this.deps.standings.read(scope),
      this.deps.players.rosterNamesOf(scope, team.teamId),
      this.deps.teams.crestUrlOf(scope, team.teamId),
    ]);
    const played = calendar.filter(
      (entry) =>
        entry.officialScore !== null &&
        (entry.homeTeamId === team.teamId || entry.awayTeamId === team.teamId),
    );
    const opponents = await this.deps.teams.identitiesOf(
      scope,
      played.flatMap((entry) => [entry.homeTeamId, entry.awayTeamId]),
    );

    return ok({
      ref: team.ref,
      name: team.name,
      crestUrl,
      roster: [...roster]
        .sort((a, b) => collator.compare(a, b))
        .map((playerName) => ({ playerName })),
      results: toPublicCalendarEntries(played, opponents, this.deps.clock.now()),
      standings: (snapshot?.tables ?? []).flatMap((table): PublicTeamStanding[] =>
        table.rows
          .filter((row) => row.teamId === team.teamId)
          .map((row) => ({
            stageKind: table.stageKind,
            groupLabel: table.groupLabel,
            row: toPublicStandingRow(row, team),
          })),
      ),
    });
  }
}
