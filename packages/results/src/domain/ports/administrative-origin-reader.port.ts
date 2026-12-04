import type { CompetitionId, EncounterId, OrganizationId } from "@futrob/shared-kernel";
import type { AdministrativeResultOrigin } from "../entities/official-result.ts";
import type { AdministrativeOriginFacts } from "../policies/administrative-result.ts";

/**
 * Reads the decision an administrative result carries out from the context that owns it:
 * a reschedule the organizer closed as a walkover (scheduling) or an administrative-defeat
 * sanction (competitions). Returns null when the origin is not that kind of decision, is no
 * longer in force, or belongs to another Encounter, competition or organization.
 */
export interface AdministrativeOriginReaderPort {
  find(input: {
    readonly organizationId: OrganizationId;
    readonly competitionId: CompetitionId;
    readonly encounterId: EncounterId;
    readonly origin: AdministrativeResultOrigin;
  }): Promise<AdministrativeOriginFacts | null>;
}
