import { publicFixtureDetail } from "../public-match-detail.ts";
import { err, ok, type Result } from "@futrob/shared-kernel";
import type { PublicFixture } from "../../domain/entities/public-competition.ts";
import type { PublicCompetitionNotFound } from "../../domain/errors/public-portal.errors.ts";
import type { PublicCompetitionKey } from "../../domain/public-competition-key.ts";
import type { GetPublicCalendarDependencies } from "../get-public-calendar/get-public-calendar.use-case.ts";
import {
  canShareFixtures,
  publicNotFound,
  resolvePublishedCompetition,
} from "../resolve-published-competition.ts";

export class GetPublicFixtureUseCase {
  constructor(private readonly deps: GetPublicCalendarDependencies) {}

  async execute(input: {
    readonly key: PublicCompetitionKey;
    readonly fixtureRef: string;
  }): Promise<Result<PublicFixture, PublicCompetitionNotFound>> {
    const resolved = await resolvePublishedCompetition(this.deps.competitions, input.key, "share");
    if (resolved.isErr()) return err(resolved.error);
    if (!canShareFixtures(resolved.value)) return err(publicNotFound());
    const { scope } = resolved.value;
    const entries = await this.deps.calendar.list(scope, { share: false, fixtures: true });
    const entry = entries.find((row) => row.fixture?.ref === input.fixtureRef);
    if (!entry?.fixture || entry.officialScore) return err(publicNotFound());
    const teams = await this.deps.teams.identitiesOf(scope, [entry.homeTeamId, entry.awayTeamId], {
      crests: true,
    });
    const detail = publicFixtureDetail(entry, teams, resolved.value, this.deps.clock.now());
    return detail ? ok(detail) : err(publicNotFound());
  }
}
