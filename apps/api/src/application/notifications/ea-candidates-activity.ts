import { createHash } from "node:crypto";
import type { AssociateEncounterCandidatesOutput, EncounterReaderPort } from "@futrob/results";
import type {
  ActorId,
  ClockPort,
  EncounterId,
  OrganizationId,
  TransactionPort,
} from "@futrob/shared-kernel";
import type { ActivityWriter } from "@/di/notifications.module.ts";
import { encounterSubject, type ActivitySubjectReaders } from "./activity-subjects.ts";

/** Tells both Teams of an Encounter when it first has EA matches they can select. */
export interface CandidateNotices {
  associated(
    input: { readonly organizationId: OrganizationId; readonly encounterId: EncounterId },
    output: AssociateEncounterCandidatesOutput,
  ): Promise<void>;
}

/** The candidate associations both Teams of an Encounter were already told of. */
export interface CandidateAnnouncements {
  /** Marks the associations as told and returns those nobody had told before. */
  markAnnounced(input: {
    readonly organizationId: OrganizationId;
    readonly encounterId: EncounterId;
    readonly associationIds: readonly string[];
    readonly at: Date;
  }): Promise<readonly string[]>;
}

/**
 * One `ea_candidates` fact each time an Encounter gains eligible candidates nobody was told of
 * (FTR-NTF-001), such as the match of a slot 2 played two days later or moved by a reschedule
 * (#360, #378). A replay, or a set that only lost matches, records nothing. The slot windows
 * overlap, so each match, not a window, is what was told. It runs after the associations are
 * stored, marking and recording in one transaction: a failure here fails the sync or the
 * recalculation, whose retry finds the same matches untold and records the fact then.
 */
export class EaCandidatesActivity implements CandidateNotices {
  constructor(
    private readonly deps: {
      readonly writer: ActivityWriter;
      readonly encounterReader: EncounterReaderPort;
      readonly readers: ActivitySubjectReaders;
      readonly transaction: TransactionPort;
      readonly announcements: CandidateAnnouncements;
      readonly clock: ClockPort;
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
    // A manual capture is announced when a Team proposes it, not as EA evidence.
    if (!encounter.acceptsProviderMatches) return;
    const subject = await encounterSubject(this.deps.readers, encounter);
    await this.deps.transaction.runInTransaction(async () => {
      const fresh = await this.deps.announcements.markAnnounced({
        organizationId: encounter.organizationId,
        encounterId: encounter.encounterId,
        associationIds: eligibleIds,
        at: this.deps.clock.now(),
      });
      if (fresh.length === 0) return;
      const told = createHash("sha256")
        .update([...fresh].sort().join("\n"))
        .digest("hex");
      await this.deps.writer.record({
        organizationId: encounter.organizationId,
        competitionId: encounter.competitionId,
        kind: "ea_candidates",
        source: { name: "ea_candidates", id: `${encounter.encounterId}:${told}` },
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
      });
    });
  }
}
