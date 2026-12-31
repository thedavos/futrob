import type { EncounterParticipantsChangePort, EncounterStartChangePort } from "@futrob/scheduling";
import type { ClockPort, EncounterId, OrganizationId } from "@futrob/shared-kernel";
import type { ActivityWriter } from "@/di/notifications.module.ts";

/**
 * A schedule change request was asked by one Team and answered by its rival. When the Encounter
 * changes Teams, that agreement no longer binds anyone who plays it: every active request is
 * cancelled, in the same transaction, before the candidates of the new pairing are associated.
 * Its notices close by Encounter: when the schedule was deleted, the requests went with it.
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
        }): Promise<void>;
      };
      readonly activity: Pick<ActivityWriter, "closeByResource">;
      readonly clock: ClockPort;
    },
  ) {}

  async participantsChanged(
    input: Parameters<EncounterParticipantsChangePort["participantsChanged"]>[0],
  ): Promise<void> {
    const { organizationId, encounterId } = input;
    const now = this.deps.clock.now();
    await this.deps.requests.cancelActiveByEncounter({
      organizationId,
      encounterId,
      cancelledAt: now,
    });
    await this.deps.activity.closeByResource({
      organizationId,
      kind: "schedule_change",
      resource: { type: "encounter", id: encounterId },
      closedAt: now,
      closedByActorId: null,
    });
    await this.deps.candidates.participantsChanged(input);
  }

  startChanged(input: Parameters<EncounterStartChangePort["startChanged"]>[0]): Promise<void> {
    return this.deps.candidates.startChanged(input);
  }
}
