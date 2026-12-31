import type {
  EncounterParticipantsChangePort,
  EncounterStartChangePort,
  ScheduleChangeRequest,
} from "@futrob/scheduling";
import type { ClockPort, EncounterId, OrganizationId } from "@futrob/shared-kernel";
import type { ScheduleChangeActivity } from "@/application/notifications/schedule-change-activity.ts";

/**
 * A schedule change request was asked by one Team and answered by its rival. When the Encounter
 * changes Teams, that agreement no longer binds anyone who plays it: every active request is
 * cancelled, in the same transaction, before the candidates of the new pairing are associated.
 */
export class CancelStaleScheduleChanges
  implements EncounterParticipantsChangePort, EncounterStartChangePort
{
  constructor(
    private readonly deps: {
      readonly candidates: EncounterParticipantsChangePort & EncounterStartChangePort;
      readonly requests: {
        cancelActiveByEncounter(input: {
          readonly organizationId: OrganizationId;
          readonly encounterId: EncounterId;
          readonly cancelledAt: Date;
        }): Promise<readonly ScheduleChangeRequest[]>;
      };
      readonly activity: Pick<ScheduleChangeActivity, "closeSettled">;
      readonly clock: ClockPort;
    },
  ) {}

  async participantsChanged(
    input: Parameters<EncounterParticipantsChangePort["participantsChanged"]>[0],
  ): Promise<void> {
    const cancelled = await this.deps.requests.cancelActiveByEncounter({
      organizationId: input.organizationId,
      encounterId: input.encounterId,
      cancelledAt: this.deps.clock.now(),
    });
    for (const request of cancelled) await this.deps.activity.closeSettled(request, null);
    await this.deps.candidates.participantsChanged(input);
  }

  startChanged(input: Parameters<EncounterStartChangePort["startChanged"]>[0]): Promise<void> {
    return this.deps.candidates.startChanged(input);
  }
}
