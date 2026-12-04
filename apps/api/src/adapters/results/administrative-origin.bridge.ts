import { isActiveSanction, SANCTION_TYPE, type CompetitionSanction } from "@futrob/competitions";
import type { AdministrativeOriginFacts, AdministrativeOriginReaderPort } from "@futrob/results";
import type { ScheduleChangeRequest } from "@futrob/scheduling";
import type { CompetitionId, OrganizationId } from "@futrob/shared-kernel";

interface ScheduleChangeRequestSource {
  findById(
    organizationId: OrganizationId,
    requestId: string,
  ): Promise<ScheduleChangeRequest | null>;
}

interface SanctionSource {
  findById(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
    sanctionId: string,
  ): Promise<CompetitionSanction | null>;
}

/**
 * Reads the decision an administrative result carries out from the context that owns it
 * (#356): a reschedule the organizer closed as a walkover, or an active administrative-defeat
 * sanction. Anything else, or the same decision on another Encounter, reads as null.
 */
export class AdministrativeOriginBridge implements AdministrativeOriginReaderPort {
  constructor(
    private readonly deps: {
      readonly scheduleChangeRequests: ScheduleChangeRequestSource;
      readonly sanctions: SanctionSource;
    },
  ) {}

  async find(
    input: Parameters<AdministrativeOriginReaderPort["find"]>[0],
  ): Promise<AdministrativeOriginFacts | null> {
    const { organizationId, competitionId, encounterId, origin } = input;
    if (origin.type === "schedule_change_request") {
      const request = await this.deps.scheduleChangeRequests.findById(organizationId, origin.id);
      if (
        !request ||
        request.status !== "resolved_by_organizer" ||
        request.competitionId !== competitionId ||
        request.encounterId !== encounterId
      ) {
        return null;
      }
      const resolution = [...request.actions]
        .reverse()
        .find((action) => action.kind === "schedule_change_resolved")?.resolution;
      return resolution?.outcome === "walkover_intended"
        ? { kind: "walkover", winningTeamId: resolution.winningTeamId }
        : null;
    }
    const sanction = await this.deps.sanctions.findById(organizationId, competitionId, origin.id);
    if (
      !sanction ||
      !isActiveSanction(sanction) ||
      sanction.type !== SANCTION_TYPE.administrativeDefeat ||
      sanction.encounterId !== encounterId
    ) {
      return null;
    }
    return { kind: "administrative_defeat", losingTeamId: sanction.teamId };
  }
}
