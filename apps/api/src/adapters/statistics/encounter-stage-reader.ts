import type { EncounterScheduleSnapshot } from "@futrob/scheduling";
import type { EncounterId } from "@futrob/shared-kernel";
import type { EncounterStageReaderPort } from "@futrob/statistics";

/** Stages of many Encounters from their schedule snapshots, in one read (#403). */
export class SchedulingEncounterStageReader implements EncounterStageReaderPort {
  constructor(
    private readonly snapshots: {
      findByIds(
        encounterIds: readonly EncounterId[],
      ): Promise<readonly EncounterScheduleSnapshot[]>;
    },
  ) {}

  async listStageIds(
    encounterIds: readonly EncounterId[],
  ): Promise<ReadonlyMap<EncounterId, string | undefined>> {
    if (encounterIds.length === 0) return new Map();
    const snapshots = await this.snapshots.findByIds([...new Set(encounterIds)]);
    return new Map(snapshots.map((snapshot) => [snapshot.encounterId, snapshot.stageId]));
  }
}
