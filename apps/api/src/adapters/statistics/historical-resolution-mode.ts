import type { EncounterIdentityReaderPort } from "@futrob/results";
import type {
  CompetitionMatchRulesReaderPort,
  EncounterStageReaderPort,
  StandingResolutionMode,
} from "@futrob/statistics";
import { asCompetitionId, asEncounterId, type EncounterId } from "@futrob/shared-kernel";
import {
  encodedStandingResolutionMode,
  type TeamContributionRow,
} from "@/adapters/statistics/team-postgres-rows.ts";

/**
 * The resolution mode of rows stored before it was frozen on the row, from the rules of
 * their Encounter's stage. Every such Encounter's stage is read at once when `encounterStages`
 * is given, and the rules once per stage (#403); a missing Encounter or rules still fail.
 */
export async function historicalResolutionModeByEncounter(input: {
  readonly rows: readonly TeamContributionRow[];
  readonly encounterReader?: EncounterIdentityReaderPort;
  readonly encounterStages?: EncounterStageReaderPort;
  readonly matchRules?: CompetitionMatchRulesReaderPort;
}): Promise<ReadonlyMap<string, StandingResolutionMode>> {
  const historical = new Map<string, TeamContributionRow>();
  for (const row of input.rows) {
    if (encodedStandingResolutionMode(row) !== null || historical.has(row.encounter_id)) continue;
    historical.set(row.encounter_id, row);
  }
  if (historical.size === 0) return new Map();

  const stages = await stagesOf([...historical.keys()].map(asEncounterId), input);
  const rulesByStage = new Map<
    string,
    ReturnType<CompetitionMatchRulesReaderPort["getPointsRules"]>
  >();
  const modes = new Map<string, StandingResolutionMode>();
  for (const [encounterId, row] of historical) {
    if (!stages.has(encounterId)) {
      throw new RangeError(
        `Cannot rehydrate team contribution ${row.id}: encounter ${row.encounter_id} is missing for historical resolutionMode`,
      );
    }
    const stageId = stages.get(encounterId);
    const key = JSON.stringify([row.competition_id, stageId ?? null]);
    let pending = rulesByStage.get(key);
    if (!pending) {
      pending = input.matchRules
        ? input.matchRules.getPointsRules({
            competitionId: asCompetitionId(row.competition_id),
            stageId,
          })
        : Promise.resolve(null);
      rulesByStage.set(key, pending);
    }
    const rules = await pending;
    if (rules === null) {
      throw new RangeError(
        `Cannot rehydrate team contribution ${row.id}: competition match rules are missing for historical resolutionMode`,
      );
    }
    modes.set(encounterId, rules.resolutionMode);
  }
  return modes;
}

/** Each known Encounter's stage; an Encounter that is not found is left out. */
async function stagesOf(
  encounterIds: readonly EncounterId[],
  input: {
    readonly encounterReader?: EncounterIdentityReaderPort;
    readonly encounterStages?: EncounterStageReaderPort;
  },
): Promise<ReadonlyMap<string, string | undefined>> {
  if (input.encounterStages) return input.encounterStages.listStageIds(encounterIds);
  const stages = new Map<string, string | undefined>();
  for (const encounterId of encounterIds) {
    const encounter = (await input.encounterReader?.getById(encounterId)) ?? null;
    if (encounter) stages.set(encounterId, encounter.stageId);
  }
  return stages;
}
