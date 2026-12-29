import { COMPETITION_PERMISSION } from "@futrob/competitions";
import type {
  ActorId,
  AuthorizationDecisionReason,
  CompetitionId,
  OrganizationId,
  Permission,
} from "@futrob/shared-kernel";
import type { AppDeps } from "@/app.ts";
import { logCorrelatedInfo } from "@/context/request-correlation.ts";
import { apiErrorResponse } from "@/http/errors.ts";
import { requireApiPermission } from "@/http/require-api-permission.ts";
import { concealRequestPublicDiagnostics } from "@/observability/performance/request-performance.ts";

type HiddenCompetitionReadReason = Exclude<AuthorizationDecisionReason, "allowed"> | "not-found";

/**
 * Conceals unauthorized, missing and mismatched competition reads behind the same 404 response
 * while preserving the original reason in correlated internal logs, suppressing diagnostic
 * `Server-Timing` headers and redacting raw path parameters in access logs (#561).
 */
export function hiddenCompetitionReadResponse(
  reason: HiddenCompetitionReadReason,
  permission: Permission = COMPETITION_PERMISSION.read,
  visibilityReason?: Exclude<AuthorizationDecisionReason, "allowed">,
): Response {
  concealRequestPublicDiagnostics();
  if (visibilityReason) {
    logCorrelatedInfo("competitions.read.hidden", { permission, reason, visibilityReason });
  } else {
    logCorrelatedInfo("competitions.read.hidden", { permission, reason });
  }
  return apiErrorResponse(404, {
    code: "competitions.not_found",
    messageKey: "errors.competitions.not_found",
  });
}

export async function requireVisibleCompetitionRead(
  deps: AppDeps,
  input: {
    readonly actorId: ActorId;
    readonly organizationId: OrganizationId;
    readonly competitionId: CompetitionId;
  },
): Promise<Response | null> {
  const decision = await deps.modules.authorization.port.decide({
    actorId: input.actorId,
    permission: COMPETITION_PERMISSION.read,
    scope: { organizationId: input.organizationId, competitionId: input.competitionId },
  });
  if (!decision.allowed) {
    return hiddenCompetitionReadResponse(
      decision.reason === "allowed" ? "denied" : decision.reason,
      COMPETITION_PERMISSION.read,
    );
  }
  return null;
}

/**
 * Guards a competition-scoped read permission without revealing invisible competitions:
 * - Allowed (including explicit permission-only grants) passes immediately.
 * - Missing/mismatched scopes and actors who cannot read the competition get the concealed 404,
 *   preserving both the original denial reason and the visibility reason in correlated logs.
 * - Actors who can read the competition without `permission` receive the normal 403.
 */
export async function requireCompetitionReadPermission(
  deps: AppDeps,
  input: {
    readonly actorId: ActorId;
    readonly organizationId: OrganizationId;
    readonly competitionId: CompetitionId;
    readonly permission: Permission;
  },
): Promise<Response | null> {
  const scope = { organizationId: input.organizationId, competitionId: input.competitionId };
  const decision = await deps.modules.authorization.port.decide({
    actorId: input.actorId,
    permission: input.permission,
    scope,
  });
  if (decision.allowed) return null;
  const originalReason = decision.reason === "allowed" ? "denied" : decision.reason;
  if (originalReason === "scope-not-found" || originalReason === "scope-mismatch") {
    return hiddenCompetitionReadResponse(originalReason, input.permission);
  }
  const visibility = await deps.modules.authorization.port.decide({
    actorId: input.actorId,
    permission: COMPETITION_PERMISSION.read,
    scope,
  });
  if (!visibility.allowed) {
    return hiddenCompetitionReadResponse(
      originalReason,
      input.permission,
      visibility.reason === "allowed" ? "denied" : visibility.reason,
    );
  }
  return requireApiPermission(deps, {
    actorId: input.actorId,
    permission: input.permission,
    scope,
  });
}
