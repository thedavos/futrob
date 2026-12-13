import { err, ok, type Result } from "@futrob/shared-kernel";
import type { PublicResult } from "../../domain/entities/public-competition.ts";
import type { PublicCompetitionNotFound } from "../../domain/errors/public-portal.errors.ts";
import type { PublicCompetitionKey } from "../../domain/public-competition-key.ts";
import type { GetPublicCalendarDependencies } from "../get-public-calendar/get-public-calendar.use-case.ts";
import { toPublicScore } from "../public-score.ts";
import { publicNotFound, resolvePublishedCompetition } from "../resolve-published-competition.ts";

export class GetPublicResultUseCase {
  constructor(private readonly deps: Omit<GetPublicCalendarDependencies, "clock">) {}

  async execute(input: {
    readonly key: PublicCompetitionKey;
    readonly resultRef: string;
  }): Promise<Result<PublicResult, PublicCompetitionNotFound>> {
    const resolved = await resolvePublishedCompetition(this.deps.competitions, input.key, "share");
    if (resolved.isErr()) return err(resolved.error);
    const { scope, name } = resolved.value;
    const entries = await this.deps.calendar.list(scope, { share: true });
    const entry = entries.find((row) => row.share?.ref === input.resultRef);
    if (!entry?.share || !entry.officialScore?.length) return err(publicNotFound());

    const teams = await this.deps.teams.identitiesOf(scope, [entry.homeTeamId, entry.awayTeamId], {
      crests: true,
    });
    const home = teams.get(entry.homeTeamId);
    const away = teams.get(entry.awayTeamId);
    if (!home || !away) return err(publicNotFound());
    return ok({
      ref: entry.share.ref,
      revision: entry.share.revision,
      competitionName: name,
      stageKind: entry.share.stageKind,
      roundNumber: entry.roundNumber,
      home: { name: home.name, crestUrl: home.crestUrl ?? null },
      away: { name: away.name, crestUrl: away.crestUrl ?? null },
      score: toPublicScore(entry.officialScore),
      resultOrigin: entry.resultOrigin ?? null,
    });
  }
}
