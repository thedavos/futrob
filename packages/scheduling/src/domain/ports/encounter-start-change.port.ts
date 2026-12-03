import type { CompetitionId, EncounterId, OrganizationId } from "@futrob/shared-kernel";

/**
 * Notifies the owners of per-Encounter data, such as official result candidates, that an
 * Encounter between two Teams moved its start. It runs inside the Encounter's lock and
 * transaction, so a failure rolls the edit back. Owners withdraw what the previous start made
 * valid; the durable schedule change handoff recomputes it for the new start later (#360).
 */
export interface EncounterStartChangePort {
  startChanged(input: {
    readonly organizationId: OrganizationId;
    readonly competitionId: CompetitionId;
    readonly encounterId: EncounterId;
  }): Promise<void>;
}
