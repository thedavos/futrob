import type { EncounterId, TeamId } from "@futrob/shared-kernel";
import type { EncounterScheduleSnapshot } from "../entities/encounter-schedule-snapshot.ts";

export interface UpcomingEncounter {
  readonly encounter: EncounterScheduleSnapshot;
  /** Start of its next OfficialMatch: later than the Encounter's own once slot 1 is played. */
  readonly startsAt: Date;
}

export interface EncounterScheduleRepository {
  findById(encounterId: EncounterId): Promise<EncounterScheduleSnapshot | null>;
  /** Returns null when an existing ID belongs to a different tenant/competition. */
  upsert(snapshot: EncounterScheduleSnapshot): Promise<EncounterScheduleSnapshot | null>;
  /**
   * Batched `upsert`: a row of a different tenant/competition is left untouched, without
   * telling the caller. Each Encounter may appear only once.
   */
  upsertMany(snapshots: readonly EncounterScheduleSnapshot[]): Promise<void>;
  deleteByEncounterIds(encounterIds: readonly EncounterId[]): Promise<void>;
  /** The Encounter with the next OfficialMatch to start, when a slot may have moved alone (#122). */
  findNextUpcomingByTeamIds(
    teamIds: readonly TeamId[],
    now: Date,
  ): Promise<UpcomingEncounter | null>;
}

export interface EncounterParticipantValidationPort {
  isApprovedParticipant(input: {
    readonly organizationId: EncounterScheduleSnapshot["organizationId"];
    readonly competitionId: EncounterScheduleSnapshot["competitionId"];
    readonly teamId: EncounterScheduleSnapshot["homeTeamId"];
  }): Promise<boolean>;
}
