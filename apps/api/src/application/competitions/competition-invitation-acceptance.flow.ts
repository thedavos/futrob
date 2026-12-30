import {
  CompetitionNotFound,
  type GetCompetitionDraftUseCase,
  type CompetitionStaffSeatRefusal,
  type JoinCompetitionError,
  type JoinCompetitionUseCase,
} from "@futrob/competitions";
import {
  InvitationInvalid,
  type AcceptedInvitation,
  type AcceptInvitationError,
  type AcceptInvitationUseCase,
  type InspectCompetitionInvitationError,
  type InspectCompetitionInvitationUseCase,
  type InspectInvitationError,
  type InspectInvitationUseCase,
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

export type RedeemedInvitation =
  | {
      readonly kind: "organization";
      readonly invitation: AcceptedInvitation;
    }
  | {
      readonly kind: "competition";
      readonly invitation: AcceptedInvitation;
      readonly competitionId: CompetitionId;
      readonly competitionName: string;
    };

export type AcceptCompetitionInvitationError =
  | InspectCompetitionInvitationError
  | InspectInvitationError
  | AcceptInvitationError
  | JoinCompetitionError
  | CompetitionStaffSeatRefusal;

/**
 * Cross-BC flow (organizations + competitions) behind `POST /competitions/invitations/accept`.
 * One transaction that rolls back on any failure, so no membership outlives a lost claim:
 *   1. inspect (read-only): the token targets a competition the actor may still join;
 *   2. the competition exists, so a missing one answers 404 without consuming anything;
 *   3. claim: the invitation row is locked before the clock is read and held until commit,
 *      so a concurrent claimer waits, then sees it consumed or expired by a fresh "now";
 *      the organization membership is written with it;
 *   4. join the competition with the role the claim returned; a new staff membership takes a
 *      staff seat there, since an invitation redeemed earlier reaches here unchecked.
 * A retry by the actor that already redeemed the invitation converges on the same memberships.
 */
export class CompetitionInvitationAcceptanceFlow {
  /** Takes the composed modules as they are; only the use cases below are reached. */
  constructor(
    private readonly modules: {
      readonly transaction: TransactionPort;
      readonly organizations: {
        readonly inspectCompetitionInvitation: InspectCompetitionInvitationUseCase;
        readonly inspectInvitation: InspectInvitationUseCase;
        readonly acceptInvitation: AcceptInvitationUseCase;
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

  /**
   * Resolves the stored invitation's scope (organization or competition) and redeems it inside
   * one atomic transaction, preserving each scope's rules, locks, idempotency, and destination.
   */
  acceptAny(input: {
    readonly actorId: ActorId;
    readonly token: string;
  }): Promise<Result<RedeemedInvitation, AcceptCompetitionInvitationError>> {
    return runAtomically<RedeemedInvitation, AcceptCompetitionInvitationError>(
      this.modules.transaction,
      () => this.acceptAnyUnchecked(input),
    );
  }

  private async acceptAnyUnchecked(input: {
    readonly actorId: ActorId;
    readonly token: string;
  }): Promise<Result<RedeemedInvitation, AcceptCompetitionInvitationError>> {
    const inspected = await this.modules.organizations.inspectInvitation.execute(input);
    if (!inspected.isOk()) return err(inspected.error);

    if (inspected.value.kind === "competition") {
      const accepted = await this.acceptCompetitionUnchecked(
        input,
        inspected.value.organizationId,
        inspected.value.competitionId,
      );
      if (!accepted.isOk()) return err(accepted.error);
      return ok({ kind: "competition", ...accepted.value });
    }

    const accepted = await this.modules.organizations.acceptInvitation.execute({
      ...input,
      requireCompetition: false,
    });
    if (!accepted.isOk()) return err(accepted.error);
    if (accepted.value.competitionId !== null) {
      return err(
        new InvitationInvalid({
          code: "organizations.invitation_invalid",
          message: "Invitation scope changed unexpectedly",
        }),
      );
    }
    return ok({ kind: "organization", invitation: accepted.value });
  }

  private async acceptUnchecked(input: {
    readonly actorId: ActorId;
    readonly token: string;
  }): Promise<Result<AcceptedCompetitionInvitation, AcceptCompetitionInvitationError>> {
    const inspected = await this.modules.organizations.inspectCompetitionInvitation.execute(input);
    if (!inspected.isOk()) return err(inspected.error);
    return this.acceptCompetitionUnchecked(
      input,
      inspected.value.organizationId,
      inspected.value.competitionId,
    );
  }

  private async acceptCompetitionUnchecked(
    input: { readonly actorId: ActorId; readonly token: string },
    organizationId: AcceptedInvitation["organizationId"],
    competitionId: CompetitionId,
  ): Promise<Result<AcceptedCompetitionInvitation, AcceptCompetitionInvitationError>> {
    const { organizations, competitions } = this.modules;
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

    const joined = await competitions.join.execute({
      organizationId,
      competitionId,
      actorId: input.actorId,
      role,
    });
    if (!joined.isOk()) return err(joined.error);

    return ok({
      invitation: {
        ...accepted.value,
        competitionRole: joined.value.role,
      },
      competitionId,
      competitionName: draft.competition.name,
    });
  }
}
