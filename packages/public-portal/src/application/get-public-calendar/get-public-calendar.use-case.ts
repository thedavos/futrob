import { err, ok, type ClockPort, type Result } from "@futrob/shared-kernel";
import type { PublicCalendar } from "../../domain/entities/public-competition.ts";
import type { PublicCompetitionNotFound } from "../../domain/errors/public-portal.errors.ts";
import type { PublicCompetitionKey } from "../../domain/public-competition-key.ts";
import type { PublicCalendarReaderPort } from "../../domain/ports/public-calendar-reader.port.ts";
import type { PublicTeamDirectoryPort } from "../../domain/ports/public-team-directory.port.ts";
import type { PublishedCompetitionReaderPort } from "../../domain/ports/published-competition-reader.port.ts";
import {
  canShareFixtures,
  isListedForSharing,
  resolvePublishedCompetition,
} from "../resolve-published-competition.ts";
import { toPublicCalendarEntries } from "../public-calendar-entries.ts";

export interface GetPublicCalendarDependencies {
  readonly competitions: PublishedCompetitionReaderPort;
  readonly calendar: PublicCalendarReaderPort;
  readonly teams: PublicTeamDirectoryPort;
  readonly clock: ClockPort;
}

export class GetPublicCalendarUseCase {
  constructor(private readonly deps: GetPublicCalendarDependencies) {}

  /**
   * Encounters of a published competition with both teams known, earliest first. Of a result
   * only the approved goals per match are shown; candidates and fixture internals never are.
   */
  async execute(input: {
    readonly key: PublicCompetitionKey;
    /** Direct distribution requires listing. Ordinary calendar visits can opt in to eligible links only. */
    readonly fixtures?: boolean;
    readonly share?: "required" | "if_listed";
  }): Promise<Result<PublicCalendar, PublicCompetitionNotFound>> {
    const resolved = await resolvePublishedCompetition(
      this.deps.competitions,
      input.key,
      input.share === "required" ? "share" : "view",
    );
    if (!resolved.isOk()) return err(resolved.error);
    const { scope, timeZone } = resolved.value;

    const share = input.share !== undefined && isListedForSharing(resolved.value);
    const fixtures = !!input.fixtures && canShareFixtures(resolved.value);
    const source = await this.deps.calendar.list(scope, { share, fixtures });
    const teams = await this.deps.teams.identitiesOf(
      scope,
      source.flatMap((entry) => [entry.homeTeamId, entry.awayTeamId]),
    );
    return ok({
      timeZone,
      entries: toPublicCalendarEntries(source, teams, this.deps.clock.now(), share, fixtures),
    });
  }
}
