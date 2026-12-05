import type {
  EncounterReaderPort,
  EncounterScheduleSnapshot,
  OfficialMatchSelection,
  OfficialResult,
  OfficialSelectionCommandOutput,
} from "@futrob/results";
import { asTeamId, type ActorId } from "@futrob/shared-kernel";
import type { ActivityWriter } from "@/di/notifications.module.ts";
import { encounterSubject, teamName, type ActivitySubjectReaders } from "./activity-subjects.ts";

/**
 * The review an operator owes a selection that nobody can settle any more. A selection reaches
 * `organizer_review` without a dispute at most once per round: leaving it approves the case or
 * returns it to selection with a new round.
 */
function reviewSource(selection: Pick<OfficialMatchSelection, "id">, round: number) {
  return { name: "selection_review" as const, id: `${selection.id}:${round}` };
}

/**
 * Projects a selection command onto the activity feed inside the command's transaction.
 * It reconciles from the command output, so every command (and its replay) converges:
 * the proposal the rival must confirm stays open, every other proposal the command
 * touched is closed, a case nobody can settle asks the operators to review it, and the
 * dispute follows its own status. Both Teams hear of the result and of a return to selection.
 */
export class SelectionActivityProjector {
  constructor(
    private readonly deps: {
      readonly writer: ActivityWriter;
      readonly encounterReader: EncounterReaderPort;
      readonly readers: ActivitySubjectReaders;
    },
  ) {}

  async project(output: OfficialSelectionCommandOutput, actorId: ActorId): Promise<void> {
    const { selection, proposal, dispute } = output;
    const pendingProposalId =
      selection.status === "awaiting_opponent_confirmation" ? selection.currentProposalId : null;

    const touched = new Set<string>();
    if (proposal) touched.add(proposal.id);
    if (proposal?.supersedesProposalId) touched.add(proposal.supersedesProposalId);
    for (const action of output.actions) if (action.proposalId) touched.add(action.proposalId);
    if (pendingProposalId) touched.delete(pendingProposalId);
    for (const proposalId of touched) {
      await this.deps.writer.close({
        source: { name: "proposal", id: proposalId },
        closedByActorId: actorId,
        closedAt: selection.updatedAt,
      });
    }

    let encounter: EncounterScheduleSnapshot | null | undefined;
    const readEncounter = async () => {
      if (encounter === undefined) {
        encounter = await this.deps.encounterReader.getById(selection.encounterId);
      }
      return encounter;
    };

    if (proposal && proposal.id === pendingProposalId && proposal.proposingTeamId) {
      const scheduled = await readEncounter();
      if (scheduled) {
        const proposingTeamId = proposal.proposingTeamId;
        const rivalTeamId =
          proposingTeamId === scheduled.homeTeamId ? scheduled.awayTeamId : scheduled.homeTeamId;
        const [subject, proposerName] = await Promise.all([
          encounterSubject(this.deps.readers, scheduled),
          teamName(this.deps.readers, scheduled.organizationId, asTeamId(proposingTeamId)),
        ]);
        await this.deps.writer.record({
          organizationId: selection.organizationId,
          competitionId: selection.competitionId,
          kind: "selection_confirmation",
          source: { name: "proposal", id: proposal.id },
          resource: { type: "encounter", id: selection.encounterId },
          // The Team that proposed: the rival confirms what that Team chose.
          subject: { ...subject, teamName: proposerName },
          actorId: proposal.proposedByActorId,
          occurredAt: proposal.createdAt,
          expiresAt: proposal.confirmationDeadline,
          recipients: [
            { audience: "team", audienceId: rivalTeamId, requiresAction: true },
            {
              audience: "organization",
              audienceId: selection.organizationId,
              requiresAction: false,
            },
          ],
        });
      }
    }

    if (selection.status === "organizer_review" && !dispute) {
      await this.openReview(selection, actorId, selection.updatedAt);
    }
    for (const action of output.actions) {
      if (action.fromStatus !== "organizer_review") continue;
      const reviewedRound =
        action.type === "returned_to_selection" ? selection.round - 1 : selection.round;
      await this.deps.writer.close({
        source: reviewSource(selection, reviewedRound),
        closedByActorId: actorId,
        closedAt: action.occurredAt,
      });
    }

    const approved = output.approvedResult;
    if (approved) {
      const scheduled = await readEncounter();
      if (scheduled) {
        await this.deps.writer.record({
          organizationId: approved.organizationId,
          competitionId: approved.competitionId,
          kind: "official_result",
          source: { name: "official_result", id: `${approved.id}:${approved.revision}` },
          resource: { type: "encounter", id: approved.encounterId },
          subject: await encounterSubject(this.deps.readers, scheduled),
          actorId: approved.approvedBy,
          occurredAt: approved.approvedAt,
          bornClosed: true,
          recipients: bothTeamsAndOrganization(scheduled),
        });
      }
    }

    const returned = output.actions.find((action) => action.type === "returned_to_selection");
    if (returned) {
      const scheduled = await readEncounter();
      if (scheduled) {
        await this.deps.writer.record({
          organizationId: selection.organizationId,
          competitionId: selection.competitionId,
          kind: "organizer_decision",
          source: {
            name: "organizer_decision",
            id: `selection-reopened:${selection.id}:${selection.round - 1}`,
          },
          resource: { type: "encounter", id: selection.encounterId },
          subject: {
            ...(await encounterSubject(this.deps.readers, scheduled)),
            outcome: "selection_reopened",
          },
          actorId: returned.actorId,
          occurredAt: returned.occurredAt,
          bornClosed: true,
          recipients: bothTeamsAndOrganization(scheduled),
        });
      }
    }

    if (!dispute) return;
    if (dispute.status === "resolved") {
      await this.deps.writer.close({
        source: { name: "match_dispute", id: dispute.id },
        closedByActorId: dispute.resolvedByActorId,
        closedAt: dispute.resolvedAt ?? selection.updatedAt,
      });
      return;
    }
    const scheduled = await readEncounter();
    await this.deps.writer.record({
      organizationId: dispute.organizationId,
      competitionId: dispute.competitionId,
      kind: "match_dispute",
      source: { name: "match_dispute", id: dispute.id },
      resource: { type: "encounter", id: dispute.encounterId },
      subject: scheduled ? await encounterSubject(this.deps.readers, scheduled) : undefined,
      actorId: dispute.openedByActorId,
      occurredAt: dispute.openedAt,
      recipients: [
        { audience: "organization", audienceId: dispute.organizationId, requiresAction: true },
      ],
    });
  }

  /**
   * The system closed the window: nobody confirmed in time, so the rival's task closes and
   * the operators of the competition must review the case.
   */
  async expired(
    input: { readonly proposalId: string; readonly actorId: ActorId },
    selection: OfficialMatchSelection,
    closedAt: Date,
  ): Promise<void> {
    await this.deps.writer.close({
      source: { name: "proposal", id: input.proposalId },
      closedByActorId: null,
      closedAt,
    });
    await this.openReview(selection, input.actorId, closedAt);
  }

  /** An operator voided the official result: both Teams learn their result is gone. */
  async voided(result: OfficialResult, actorId: ActorId): Promise<void> {
    const scheduled = await this.deps.encounterReader.getById(result.encounterId);
    if (!scheduled) return;
    await this.deps.writer.record({
      organizationId: result.organizationId,
      competitionId: result.competitionId,
      kind: "organizer_decision",
      source: { name: "organizer_decision", id: `result-voided:${result.id}:${result.revision}` },
      resource: { type: "encounter", id: result.encounterId },
      subject: {
        ...(await encounterSubject(this.deps.readers, scheduled)),
        outcome: "result_voided",
      },
      actorId,
      bornClosed: true,
      recipients: bothTeamsAndOrganization(scheduled),
    });
  }

  private async openReview(
    selection: OfficialMatchSelection,
    actorId: ActorId,
    occurredAt: Date,
  ): Promise<void> {
    const scheduled = await this.deps.encounterReader.getById(selection.encounterId);
    await this.deps.writer.record({
      organizationId: selection.organizationId,
      competitionId: selection.competitionId,
      kind: "selection_review",
      source: reviewSource(selection, selection.round),
      resource: { type: "encounter", id: selection.encounterId },
      subject: scheduled ? await encounterSubject(this.deps.readers, scheduled) : undefined,
      actorId,
      occurredAt,
      recipients: [
        { audience: "organization", audienceId: selection.organizationId, requiresAction: true },
      ],
    });
  }
}

function bothTeamsAndOrganization(encounter: EncounterScheduleSnapshot) {
  return [
    { audience: "team" as const, audienceId: encounter.homeTeamId, requiresAction: false },
    { audience: "team" as const, audienceId: encounter.awayTeamId, requiresAction: false },
    {
      audience: "organization" as const,
      audienceId: encounter.organizationId,
      requiresAction: false,
    },
  ];
}
