import type { CompetitionEncounterProgressPort } from "@futrob/competitions";
import type { FixturePlanRepository } from "@futrob/scheduling";
import type { CompetitionId, OrganizationId } from "@futrob/shared-kernel";
import { pairedEncounters } from "@/application/scheduling/paired-encounters.ts";
import type { OfficialResultScoreSource } from "@/application/scheduling/official-encounter-scores.ts";

/**
 * Encounters of the active fixture that will still get a result but have no approved one, read
 * from scheduling and results for the competitions' finish confirmation.
 */
export class CompetitionEncounterProgressBridge implements CompetitionEncounterProgressPort {
  constructor(
    private readonly deps: {
      readonly fixturePlans: Pick<FixturePlanRepository, "listActive">;
      readonly officialResults: {
        listScoresByCompetition(
          competitionId: CompetitionId,
          organizationId?: OrganizationId,
        ): Promise<readonly OfficialResultScoreSource[]>;
      };
    },
  ) {}

  async countUnofficialEncounters(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
  ): Promise<number> {
    const [plans, results] = await Promise.all([
      this.deps.fixturePlans.listActive(organizationId, competitionId),
      this.deps.officialResults.listScoresByCompetition(competitionId, organizationId),
    ]);
    const official = new Set(
      results.filter((result) => result.status === "approved").map((result) => result.encounterId),
    );
    return plans.flatMap(pairedEncounters).filter(({ encounter }) => !official.has(encounter.id))
      .length;
  }
}
