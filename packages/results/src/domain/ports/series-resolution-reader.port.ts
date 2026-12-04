import type { CompetitionId, EncounterId, OrganizationId } from "@futrob/shared-kernel";
import type { SeriesResolutionMode } from "../policies/administrative-result.ts";

/**
 * Reads how scheduling decides the Encounter's series, so an administrative winner is judged
 * by the same rule the bracket advances with. Null when the Encounter has no series, which
 * is judged on aggregate goals.
 */
export interface SeriesResolutionReaderPort {
  find(input: {
    readonly organizationId: OrganizationId;
    readonly competitionId: CompetitionId;
    readonly encounterId: EncounterId;
  }): Promise<SeriesResolutionMode | null>;
}
