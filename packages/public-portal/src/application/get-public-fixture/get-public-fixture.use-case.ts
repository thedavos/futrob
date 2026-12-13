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
    const { scope, name, timeZone } = resolved.value;
    const entries = await this.deps.calendar.list(scope, { share: false, fixtures: true });
    const entry = entries.find((row) => row.fixture?.ref === input.fixtureRef);
    if (!entry?.fixture || entry.officialScore) return err(publicNotFound());
    const teams = await this.deps.teams.identitiesOf(scope, [entry.homeTeamId, entry.awayTeamId], {
      crests: true,
    });
    const home = teams.get(entry.homeTeamId);
    const away = teams.get(entry.awayTeamId);
    if (!home || !away || entry.scheduledStartAt.getTime() <= this.deps.clock.now().getTime())
      return err(publicNotFound());
    return ok({
      ref: entry.fixture.ref,
      competitionName: name,
      stageKind: entry.fixture.stageKind,
      roundNumber: entry.roundNumber,
      scheduledStartAt: entry.scheduledStartAt,
      timeZone,
      home: { name: home.name, crestUrl: home.crestUrl ?? null },
      away: { name: away.name, crestUrl: away.crestUrl ?? null },
    });
  }
}
