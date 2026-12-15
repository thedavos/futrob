import { err, ok, type ClockPort, type Result } from "@futrob/shared-kernel";
import type {
  PublicCalendar,
  PublicFixture,
  PublicResult,
} from "../../domain/entities/public-competition.ts";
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
import { publicFixtureDetail, publicResultDetail } from "../public-match-detail.ts";
import { toPublicCalendarEntries } from "../public-calendar-entries.ts";

type CalendarRead = PublicCalendar & {
  /** API-only version inputs. Never serialize the source revisions. */
  readonly graphics?: readonly (PublicResult | PublicFixture)[];
};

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
    readonly roundRef?: string;
    readonly fixtures?: boolean;
    readonly share?: "required" | "if_listed";
  }): Promise<Result<CalendarRead, PublicCompetitionNotFound>> {
    const resolved = await resolvePublishedCompetition(
      this.deps.competitions,
      input.key,
      input.roundRef || input.share === "required" ? "share" : "view",
    );
    if (!resolved.isOk()) return err(resolved.error);
    const { scope, timeZone } = resolved.value;

    const share =
      !!input.roundRef || (input.share !== undefined && isListedForSharing(resolved.value));
    const fixtures = !!input.fixtures && canShareFixtures(resolved.value);
    const calendar = await this.deps.calendar.list(scope, { share, fixtures });
    const source = input.roundRef
      ? calendar.filter((row) => row.roundRef === input.roundRef)
      : calendar;
    const teams = await this.deps.teams.identitiesOf(
      scope,
      source.flatMap((entry) => [entry.homeTeamId, entry.awayTeamId]),
      input.roundRef ? { crests: true } : undefined,
    );
    const now = this.deps.clock.now();
    const entries = toPublicCalendarEntries(source, teams, now, share, fixtures);
    if (!input.roundRef) return ok({ timeZone, entries });

    const graphics: (PublicResult | PublicFixture)[] = [];
    for (const row of source) {
      const match = row.officialScore
        ? publicResultDetail(row, teams, resolved.value)
        : fixtures
          ? publicFixtureDetail(row, teams, resolved.value, now)
          : null;
      if (match) graphics.push(match);
    }
    return ok({ timeZone, entries, graphics });
  }
}
