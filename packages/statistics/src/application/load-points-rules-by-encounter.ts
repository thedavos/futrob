import type { EncounterIdentityReaderPort } from "@futrob/results";
import type { CompetitionId, EncounterId } from "@futrob/shared-kernel";
import type { TeamMatchContribution } from "../domain/entities/team-match-contribution.ts";
import type {
  CompetitionMatchPointsRules,
  CompetitionMatchRulesReaderPort,
} from "../domain/ports/competition-match-rules-reader.port.ts";
import type { EncounterStageReaderPort } from "../domain/ports/encounter-stage-reader.port.ts";
import { DEFAULT_COMPETITION_MATCH_POINTS } from "../domain/policies/build-competition-standings.ts";

/**
 * Points rules of every Encounter the contributions name. Stages are read in one call and the
 * competition rules once per distinct stage (#403), so a league reads them once whatever the
 * number of Encounters played; each Encounter still gets its own stage's rules.
 */
export async function loadPointsRulesByEncounter(input: {
  readonly competitionId: CompetitionId;
  readonly contributions: readonly TeamMatchContribution[];
  readonly matchRules: CompetitionMatchRulesReaderPort;
  readonly encounterReader?: EncounterIdentityReaderPort;
  readonly encounterStages?: EncounterStageReaderPort;
}): Promise<ReadonlyMap<string, CompetitionMatchPointsRules>> {
  const encounterIds = [
    ...new Set(input.contributions.map((contribution) => contribution.encounterId)),
  ];
  if (encounterIds.length === 0) return new Map();
  const stages = await stageIdsOf(encounterIds, input);
  const rulesByStage = new Map<string | undefined, Promise<CompetitionMatchPointsRules>>();
  const rulesOf = (stageId: string | undefined) => {
    const cached = rulesByStage.get(stageId);
    if (cached) return cached;
    const loaded = input.matchRules
      .getPointsRules({ competitionId: input.competitionId, stageId })
      .then((rules) => rules ?? DEFAULT_COMPETITION_MATCH_POINTS);
    rulesByStage.set(stageId, loaded);
    return loaded;
  };
  const entries = await Promise.all(
    encounterIds.map(
      async (encounterId) => [encounterId, await rulesOf(stages.get(encounterId))] as const,
    ),
  );
  return new Map(entries);
}

/** One batched read when the stage port is wired; otherwise the per-Encounter reader. */
async function stageIdsOf(
  encounterIds: readonly EncounterId[],
  input: {
    readonly encounterReader?: EncounterIdentityReaderPort;
    readonly encounterStages?: EncounterStageReaderPort;
  },
): Promise<ReadonlyMap<EncounterId, string | undefined>> {
  if (input.encounterStages) return input.encounterStages.listStageIds(encounterIds);
  const reader = input.encounterReader;
  if (!reader) return new Map();
  const encounters = await Promise.all(
    encounterIds.map(
      async (encounterId) => [encounterId, await reader.getById(encounterId)] as const,
    ),
  );
  return new Map(
    encounters.flatMap(([encounterId, encounter]) =>
      encounter ? [[encounterId, encounter.stageId] as const] : [],
    ),
  );
}
