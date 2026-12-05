import { createHash } from "node:crypto";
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
 * One `ea_candidates` fact per set of eligible candidates of an Encounter (FTR-NTF-001). A re-sync
 * or recalculation that finds the same matches records nothing new; a sync that adds a match,
 * such as the one of a slot 2 played two days later or moved by a reschedule (#360, #378), tells
 * both Teams again with the new count. The slot windows overlap, so the set, not a window, is
 * what was told. It runs after the associations are stored: a failure here fails the sync or the
 * recalculation, whose retry associates the same set again and records the fact then.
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
    const eligibleIds = output.associations
      .filter((association) => association.eligible)
      .map((association) => association.id)
      .sort();
    const eligible = eligibleIds.length;
    if (eligible === 0) return;
    const actorId = await this.deps.resolveSystemActor();
    if (!actorId) return;
    const encounter = await this.deps.encounterReader.getById(input.encounterId);
    if (!encounter || encounter.organizationId !== input.organizationId) return;
    const candidateSet = createHash("sha256").update(eligibleIds.join("\n")).digest("hex");
    const subject = await encounterSubject(this.deps.readers, encounter);
    await this.deps.transaction.runInTransaction(() =>
      this.deps.writer.record({
        organizationId: encounter.organizationId,
        competitionId: encounter.competitionId,
        kind: "ea_candidates",
        source: { name: "ea_candidates", id: `${encounter.encounterId}:${candidateSet}` },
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
