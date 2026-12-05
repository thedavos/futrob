import type { OrganizationId, TeamId } from "@futrob/shared-kernel";
import type { EncounterScheduleSnapshot } from "../entities/encounter-schedule-snapshot.ts";

export interface EncounterWindowReaderPort {
  /**
   * Encounters of every organization whose start or any OfficialMatch slot start falls in
   * `[from, to]`, by Encounter start and id. Placeholder Encounters are left out. `after` is the
   * last Encounter of the previous page.
   */
  listStartingBetween(input: {
    readonly from: Date;
    readonly to: Date;
    readonly limit: number;
    readonly after?: Pick<EncounterScheduleSnapshot, "scheduledStartAt" | "encounterId">;
  }): Promise<readonly EncounterScheduleSnapshot[]>;
  listByOrganizationTeamsAndWindow(input: {
    readonly organizationId: OrganizationId;
    readonly teamIds: readonly TeamId[];
    readonly from: Date;
    readonly to: Date;
  }): Promise<readonly EncounterScheduleSnapshot[]>;
}
