import type { SeriesResolutionMode, SeriesResolutionReaderPort } from "@futrob/results";
import type { FixturePlanRepository } from "@futrob/scheduling";

/**
 * Reads the series rule of an Encounter from the active fixture plans that scheduling
 * advances the bracket with (#356), so an administrative winner is judged by the same rule.
 */
export class FixtureSeriesResolutionReader implements SeriesResolutionReaderPort {
  constructor(private readonly plans: Pick<FixturePlanRepository, "listActive">) {}

  async find(
    input: Parameters<SeriesResolutionReaderPort["find"]>[0],
  ): Promise<SeriesResolutionMode | null> {
    const plans = await this.plans.listActive(input.organizationId, input.competitionId);
    for (const plan of plans) {
      for (const stage of plan.stages) {
        for (const round of stage.rounds) {
          const encounter = round.encounters.find((row) => row.id === input.encounterId);
          if (encounter) return encounter.series?.resolutionMode ?? null;
        }
      }
    }
    return null;
  }
}
