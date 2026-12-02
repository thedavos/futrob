import { isPlayStoppedStatus } from "../../domain/policies/competition-lifecycle.ts";
import {
  err,
  ok,
  type ActorId,
  type AuthorizationPort,
  type CompetitionId,
  type OrganizationId,
  type Result,
} from "@futrob/shared-kernel";
import type { CompetitionEntry } from "../../domain/entities/competition-entry.ts";
import {
  CompetitionNotFound,
  CompetitionRegistrationClosed,
  CompetitionAuthorizationForbidden,
  EntryAlreadyDecided,
  EntryNotFound,
  type ApproveCompetitionEntryError,
} from "../../domain/errors/competition.errors.ts";
import type { CompetitionEntryRepository } from "../../domain/ports/competition-entry.repository.ts";
import type { CompetitionRepository } from "../../domain/ports/competition.repository.ts";
import type { CompetitionPlanLimitsPort } from "../../domain/ports/competition-plan-limits.port.ts";
import { approvedTeamCapacityError } from "../team-capacity.ts";
import { COMPETITION_PERMISSION } from "../../domain/policies/competition-permissions.ts";

export interface ApproveCompetitionEntryInput {
  readonly actorId: ActorId;
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
  readonly entryId: string;
}

export class ApproveCompetitionEntryUseCase {
  constructor(
    private readonly deps: {
      readonly entries: CompetitionEntryRepository;
      readonly competitions: CompetitionRepository;
      readonly planLimits: CompetitionPlanLimitsPort;
      readonly authorization: AuthorizationPort;
    },
  ) {}

  async execute(
    input: ApproveCompetitionEntryInput,
  ): Promise<Result<CompetitionEntry, ApproveCompetitionEntryError>> {
    const decision = await this.deps.authorization.decide({
      actorId: input.actorId,
      permission: COMPETITION_PERMISSION.participantsManage,
      scope: { organizationId: input.organizationId, competitionId: input.competitionId },
    });
    if (!decision.allowed) {
      return err(
        new CompetitionAuthorizationForbidden({
          code: "authorization.forbidden",
          message: "Cannot approve entries in this competition",
          permission: COMPETITION_PERMISSION.participantsManage,
        }),
      );
    }
    const entry = await this.deps.entries.findById(input.organizationId, input.entryId);
    if (!entry || entry.competitionId !== input.competitionId) {
      return err(
        new EntryNotFound({
          code: "competitions.entry_not_found",
          message: "Competition entry not found",
        }),
      );
    }

    if (entry.status !== "pending") {
      return err(
        new EntryAlreadyDecided({
          code: "competitions.entry_already_decided",
          message: "Competition entry is no longer pending",
        }),
      );
    }

    const draft = await this.deps.competitions.findById(input.organizationId, input.competitionId);
    if (!draft) {
      return err(
        new CompetitionNotFound({
          code: "competitions.not_found",
          message: "Competition not found",
        }),
      );
    }

    if (isPlayStoppedStatus(draft.competition.status)) {
      return err(
        new CompetitionRegistrationClosed({
          code: "competitions.registration_closed",
          message: "The competition no longer accepts entries",
        }),
      );
    }

    const approved = await this.deps.entries.countApprovedByCompetition(
      input.organizationId,
      input.competitionId,
    );
    const full = await approvedTeamCapacityError(this.deps.planLimits, draft.competition, approved);
    if (full) return err(full);

    return ok(
      await this.deps.entries.save({
        ...entry,
        status: "approved",
      }),
    );
  }
}
