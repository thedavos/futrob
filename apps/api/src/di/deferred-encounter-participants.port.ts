import type { EncounterParticipantsChangePort, EncounterStartChangePort } from "@futrob/scheduling";

type EncounterChangePort = EncounterParticipantsChangePort & EncounterStartChangePort;

/** Scheduling is composed before results; results binds the candidate side afterwards. */
export class DeferredEncounterParticipantsChangePort implements EncounterChangePort {
  private target: EncounterChangePort | null = null;

  bind(target: EncounterChangePort): void {
    if (this.target) throw new Error("EncounterParticipantsChangePort is already bound");
    this.target = target;
  }

  participantsChanged(
    input: Parameters<EncounterParticipantsChangePort["participantsChanged"]>[0],
  ) {
    return this.bound().participantsChanged(input);
  }

  startChanged(input: Parameters<EncounterStartChangePort["startChanged"]>[0]) {
    return this.bound().startChanged(input);
  }

  private bound(): EncounterChangePort {
    if (!this.target) throw new Error("EncounterParticipantsChangePort has not been bound");
    return this.target;
  }
}
