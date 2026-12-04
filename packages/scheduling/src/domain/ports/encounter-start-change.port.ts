import type { CompetitionId, EncounterId, OrganizationId } from "@futrob/shared-kernel";

/**
 * Notifies the owners of per-Encounter data, such as official result candidates, that an
 * Encounter between two Teams moved the start of any slot, by a fixture edit (#360) or an
 * applied reschedule (#378). It runs inside the Encounter's lock and transaction, so a failure
 * rolls the change back. Owners withdraw what the previous start made valid; the durable
 * schedule change handoff recomputes it for the new start later.
 */
export interface EncounterStartChangePort {
  startChanged(input: {
    readonly organizationId: OrganizationId;
    readonly competitionId: CompetitionId;
    readonly encounterId: EncounterId;
  }): Promise<void>;
}
