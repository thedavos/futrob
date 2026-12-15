import {
  err,
  ok,
  type ActorId,
  type AuthorizationPort,
  type CompetitionId,
  type OrganizationId,
  type Permission,
  type Result,
} from "@futrob/shared-kernel";
import {
  CompetitionNotFound,
  type CompetitionAuthorizationForbidden,
} from "../../domain/errors/competition.errors.ts";
import { SanctionsClosed } from "../../domain/errors/sanction.errors.ts";
import { canSanction } from "../../domain/policies/competition-lifecycle.ts";
import { COMPETITION_PERMISSION } from "../../domain/policies/competition-permissions.ts";
import type {
  CompetitionDraft,
  CompetitionRepository,
} from "../../domain/ports/competition.repository.ts";
import { competitionForbidden } from "../require-competition-permission.ts";

export interface SanctionScope {
  readonly actorId: ActorId;
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
}

/** Permission first, then the competition in this organization. */
export async function requireCompetitionAccess(
  deps: {
    readonly authorization: AuthorizationPort;
    readonly competitions: Pick<CompetitionRepository, "findById">;
  },
  scope: SanctionScope,
  permission: Permission,
): Promise<Result<CompetitionDraft, CompetitionAuthorizationForbidden | CompetitionNotFound>> {
  const decision = await deps.authorization.decide({
    actorId: scope.actorId,
    permission,
    scope: { organizationId: scope.organizationId, competitionId: scope.competitionId },
  });
  if (!decision.allowed) {
    // A deleted competition has no scope to authorize. Only organization-wide readers
    // may learn it is missing. Never override an explicit denial or authorize a command.
    if (
      permission === COMPETITION_PERMISSION.sanctionsRead &&
      decision.reason === "scope-not-found"
    ) {
      const organization = await deps.authorization.decide({
        actorId: scope.actorId,
        permission,
        scope: { organizationId: scope.organizationId },
      });
      if (organization.allowed) return err(competitionNotFound());
    }
    return err(competitionForbidden(permission));
  }
  const draft = await deps.competitions.findById(scope.organizationId, scope.competitionId);
  if (!draft) return err(competitionNotFound());
  return ok(draft);
}

function competitionNotFound() {
  return new CompetitionNotFound({
    code: "competitions.not_found",
    message: "Competition not found",
  });
}

/** Imposing or revoking needs `sanctions.manage` and a competition in a sanctionable status. */
export async function requireSanctionableCompetition(
  deps: {
    readonly authorization: AuthorizationPort;
    readonly competitions: Pick<CompetitionRepository, "findById">;
  },
  scope: SanctionScope,
): Promise<
  Result<
    CompetitionDraft,
    CompetitionAuthorizationForbidden | CompetitionNotFound | SanctionsClosed
  >
> {
  const draft = await requireCompetitionAccess(deps, scope, COMPETITION_PERMISSION.sanctionsManage);
  if (draft.isErr()) return draft;
  if (!canSanction(draft.value.competition.status)) {
    return err(
      new SanctionsClosed({
        code: "competitions.sanctions_closed",
        message: "Sanctions can only change once the competition is open and before it is archived",
      }),
    );
  }
  return draft;
}
