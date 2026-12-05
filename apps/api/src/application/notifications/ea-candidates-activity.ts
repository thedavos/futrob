import type { AssociateEncounterCandidatesOutput, EncounterReaderPort } from "@futrob/results";
import type { ActorId, EncounterId, OrganizationId, TransactionPort } from "@futrob/shared-kernel";
import type { ActivityWriter } from "@/di/notifications.module.ts";
import { encounterSubject, type ActivitySubjectReaders } from "./activity-subjects.ts";

/** Tells both Teams of an Encounter when it first has EA matches they can select. */
export interface CandidateNotices {
  associated(
    input: { readonly organizationId: OrganizationId; readonly encounterId: EncounterId },
    output: AssociateEncounterCandidatesOutput,
  ): Promise<void>;
}

/**
 * One `ea_candidates` fact per Encounter and candidate windows (FTR-NTF-001). A re-sync of the
 * same matches, or more matches in the same windows, records nothing new. A reschedule moves
 * a window (#360, #378), so the matches of the new start are told once more. It runs after the
 * associations are stored: a failure here fails the sync or the recalculation, whose retry
 * associates the same set again and records the fact then.
 */
export class EaCandidatesActivity implements CandidateNotices {
  constructor(
    private readonly deps: {
      readonly writer: ActivityWriter;
      readonly encounterReader: EncounterReaderPort;
      readonly readers: ActivitySubjectReaders;
      readonly transaction: TransactionPort;
      /** Nobody caused a sync's candidates: the results system actor records them. */
      readonly resolveSystemActor: () => Promise<ActorId | null>;
    },
  ) {}

  async associated(
    input: { readonly organizationId: OrganizationId; readonly encounterId: EncounterId },
    output: AssociateEncounterCandidatesOutput,
  ): Promise<void> {
    if (output.status !== "associated") return;
    const eligible = output.associations.filter((association) => association.eligible).length;
    if (eligible === 0) return;
    const actorId = await this.deps.resolveSystemActor();
    if (!actorId) return;
    const encounter = await this.deps.encounterReader.getById(input.encounterId);
    if (!encounter || encounter.organizationId !== input.organizationId) return;
    const windows = output.windows.map((window) => window.from.toISOString()).join(",");
    const subject = await encounterSubject(this.deps.readers, encounter);
    await this.deps.transaction.runInTransaction(() =>
      this.deps.writer.record({
        organizationId: encounter.organizationId,
        competitionId: encounter.competitionId,
        kind: "ea_candidates",
        source: { name: "ea_candidates", id: `${encounter.encounterId}:${windows}` },
        resource: { type: "encounter", id: encounter.encounterId },
        subject,
        actorId,
        bornClosed: true,
        recipients: [encounter.homeTeamId, encounter.awayTeamId].map((teamId) => ({
          audience: "team" as const,
          audienceId: teamId,
          requiresAction: false,
        })),
        emailDetails: { candidateCount: eligible },
      }),
    );
  }
}
