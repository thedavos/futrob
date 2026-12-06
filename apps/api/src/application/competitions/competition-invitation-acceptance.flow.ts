import {
  CompetitionNotFound,
  type GetCompetitionDraftUseCase,
  type JoinCompetitionError,
  type JoinCompetitionUseCase,
} from "@futrob/competitions";
import {
  InvitationInvalid,
  type AcceptedInvitation,
  type AcceptInvitationError,
  type AcceptInvitationUseCase,
  type CheckStaffSeatUseCase,
  type InspectCompetitionInvitationError,
  type OrganizationStaffLimitReached,
  type InspectCompetitionInvitationUseCase,
} from "@futrob/organizations";
import {
  err,
  ok,
  type ActorId,
  type CompetitionId,
  type Result,
  type TransactionPort,
} from "@futrob/shared-kernel";
import { runAtomically } from "@/application/notifications/run-atomically.ts";

export interface AcceptedCompetitionInvitation {
  readonly invitation: AcceptedInvitation;
  readonly competitionId: CompetitionId;
  readonly competitionName: string;
}

export type AcceptCompetitionInvitationError =
  | InspectCompetitionInvitationError
  | AcceptInvitationError
  | OrganizationStaffLimitReached
  | JoinCompetitionError;

/**
 * Cross-BC flow (organizations + competitions) behind `POST /competitions/invitations/accept`.
 * One transaction that rolls back on any failure, so no membership outlives a lost claim:
 *   1. inspect (read-only): the token targets a competition the actor may still join;
 *   2. the competition exists, so a missing one answers 404 without consuming anything;
 *   3. claim: the invitation row is locked before the clock is read and held until commit,
 *      so a concurrent claimer waits, then sees it consumed or expired by a fresh "now";
 *      the organization membership is written with it;
 *   4. join the competition with the role the claim returned, checking a staff seat first:
 *      an invitation redeemed earlier without a competition seat reaches here unchecked.
 * A retry by the actor that already redeemed the invitation converges on the same memberships.
 */
export class CompetitionInvitationAcceptanceFlow {
  /** Takes the composed modules as they are; only the use cases below are reached. */
  constructor(
    private readonly modules: {
      readonly transaction: TransactionPort;
      readonly organizations: {
        readonly inspectCompetitionInvitation: InspectCompetitionInvitationUseCase;
        readonly acceptInvitation: AcceptInvitationUseCase;
        readonly checkStaffSeat: CheckStaffSeatUseCase;
      };
      readonly competitions: {
        readonly getDraft: GetCompetitionDraftUseCase;
        readonly join: JoinCompetitionUseCase;
      };
    },
  ) {}

  accept(input: {
    readonly actorId: ActorId;
    readonly token: string;
  }): Promise<Result<AcceptedCompetitionInvitation, AcceptCompetitionInvitationError>> {
    return runAtomically<AcceptedCompetitionInvitation, AcceptCompetitionInvitationError>(
      this.modules.transaction,
      () => this.acceptUnchecked(input),
    );
  }

  private async acceptUnchecked(input: {
    readonly actorId: ActorId;
    readonly token: string;
  }): Promise<Result<AcceptedCompetitionInvitation, AcceptCompetitionInvitationError>> {
    const { organizations, competitions } = this.modules;
    const inspected = await organizations.inspectCompetitionInvitation.execute(input);
    if (!inspected.isOk()) return err(inspected.error);
    const { organizationId, competitionId } = inspected.value;

    const draft = await competitions.getDraft.execute({ organizationId, competitionId });
    if (!draft) {
      return err(
        new CompetitionNotFound({
          code: "competitions.not_found",
          message: "Competition not found",
        }),
      );
    }

    const accepted = await organizations.acceptInvitation.execute({
      ...input,
      requireCompetition: true,
    });
    if (!accepted.isOk()) return err(accepted.error);
    const role = accepted.value.competitionRole;
    if (accepted.value.competitionId !== competitionId || !role) {
      return err(
        new InvitationInvalid({
          code: "organizations.invitation_invalid",
          message: "Invitation does not target a competition",
        }),
      );
    }

    if (role === "staff") {
      const seat = await organizations.checkStaffSeat.execute({
        organizationId,
        candidateActorId: input.actorId,
      });
      if (!seat.isOk()) return err(seat.error);
    }

    const joined = await competitions.join.execute({
      organizationId,
      competitionId,
      actorId: input.actorId,
      role,
    });
    if (!joined.isOk()) return err(joined.error);

    return ok({
      invitation: accepted.value,
      competitionId,
      competitionName: draft.competition.name,
    });
  }
}
