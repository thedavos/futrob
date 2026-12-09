import type { EncounterId } from "@futrob/shared-kernel";

/**
 * Fixture stage of many Encounters in one read, to pick each one's points rules (#403).
 * An Encounter that is not found is absent from the map; one without a stage maps to
 * `undefined`. Both select the regular stage's rules, as a missing Encounter always has.
 */
export interface EncounterStageReaderPort {
  listStageIds(
    encounterIds: readonly EncounterId[],
  ): Promise<ReadonlyMap<EncounterId, string | undefined>>;
}
