import {
  err,
  ok,
  type Result,
  type ActorId,
  type ClockPort,
  type CompetitionId,
  type OrganizationId,
} from "@futrob/shared-kernel";
import type {
  CompetitionMembership,
  CompetitionMembershipRole,
} from "../../domain/entities/competition-membership.ts";
import {
  CompetitionNotFound,
  type JoinCompetitionError,
} from "../../domain/errors/competition.errors.ts";
import type { CompetitionMembershipRepository } from "../../domain/ports/competition-membership.repository.ts";
import type {
  CompetitionStaffSeatPort,
  CompetitionStaffSeatRefusal,
} from "../../domain/ports/competition-staff-seat.port.ts";
import type { CompetitionRepository } from "../../domain/ports/competition.repository.ts";

export interface JoinCompetitionInput {
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
  readonly actorId: ActorId;
  readonly role: CompetitionMembershipRole;
}

/**
 * Idempotent: an actor already in the competition gets their membership back as it is now,
 * whatever role the caller asks for. Only a new staff membership takes a staff seat.
 */
export class JoinCompetitionUseCase {
  constructor(
    private readonly deps: {
      readonly competitions: CompetitionRepository;
      readonly memberships: CompetitionMembershipRepository;
      readonly clock: ClockPort;
      readonly staffSeats: Pick<CompetitionStaffSeatPort, "refusal">;
    },
  ) {}

  async execute(
    input: JoinCompetitionInput,
  ): Promise<Result<CompetitionMembership, JoinCompetitionError | CompetitionStaffSeatRefusal>> {
    const competition = await this.deps.competitions.findById(
      input.organizationId,
      input.competitionId,
    );
    if (!competition) {
      return err(
        new CompetitionNotFound({
          code: "competitions.not_found",
          message: "Competition not found",
        }),
      );
    }
    const existing = await this.deps.memberships.findByCompetitionAndActor(
      input.competitionId,
      input.actorId,
    );
    if (existing) return ok(existing);
    if (input.role === "staff") {
      const refusal = await this.deps.staffSeats.refusal(input.organizationId, input.actorId);
      if (refusal) return err(refusal);
    }
    return ok(
      await this.deps.memberships.add({
        ...input,
        createdAt: this.deps.clock.now(),
      }),
    );
  }
}
