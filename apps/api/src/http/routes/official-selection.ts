import { apiErrorResponse, failureToHttp } from "@/http/errors.ts";
import type { OfficialSelectionIncludeQuery } from "@futrob/api-contracts";
import type { OfficialSelectionCommandOutput } from "@futrob/results";
import {
  asCompetitionId,
  asEncounterId,
  asOrganizationId,
  asTeamId,
  type Result,
} from "@futrob/shared-kernel";
import { type Context, type Hono } from "hono";
import type { AppDeps } from "@/app.ts";
import {
  teamOfficialSelectionFailureToHttp,
  operatorOfficialSelectionFailureToHttp,
  toApprovedResultDto,
  toCompetitionDisputesDto,
  toOfficialSelectionCommandResponse,
  toOfficialSelectionViewDto,
  type AdministrativeVocabulary,
  type TeamOfficialSelectionError,
  type OperatorOfficialSelectionError,
} from "@/http/mappers/official-selection.ts";
import type { ServiceAuthVariables } from "@/http/middleware/service-auth.ts";
import { createServiceOpenApiRouter } from "@/http/openapi/router.ts";
import {
  voidOfficialResultRoute,
  confirmOfficialSelectionRoute,
  getOperatorOfficialSelectionRoute,
  getTeamOfficialSelectionRoute,
  listCompetitionDisputesRoute,
  openMatchDisputeRoute,
  proposeAlternativeOfficialSelectionRoute,
  proposeOfficialSelectionRoute,
  recordAdministrativeResultRoute,
  rejectOfficialSelectionRoute,
  resolveMatchDisputeRoute,
  reviewMatchDisputeRoute,
} from "@/http/openapi/routes/results.ts";
import { jsonResponse } from "@/utils/http-response.ts";

type SecuredContext = Context<{ Variables: ServiceAuthVariables }>;

function operatorCommandScope(
  c: SecuredContext,
  organizationId: string,
  encounterId: string,
  body: { expectedVersion: number; commandKey: string },
) {
  return {
    actorId: c.get("actorId"),
    organizationId: asOrganizationId(organizationId),
    encounterId: asEncounterId(encounterId),
    expectedVersion: body.expectedVersion,
    commandKey: body.commandKey,
  };
}

function commandScope(
  c: SecuredContext,
  organizationId: string,
  encounterId: string,
  body: { actingTeamId: string; expectedVersion: number; commandKey: string },
) {
  return {
    ...operatorCommandScope(c, organizationId, encounterId, body),
    actingTeamId: asTeamId(body.actingTeamId),
  };
}

function commandResponse(
  outcome: Result<OfficialSelectionCommandOutput, TeamOfficialSelectionError>,
): Response {
  if (outcome.isErr()) return teamOfficialSelectionFailureToHttp(outcome.error);
  return jsonResponse(toOfficialSelectionCommandResponse(outcome.value));
}

function operatorCommandResponse(
  outcome: Result<OfficialSelectionCommandOutput, OperatorOfficialSelectionError>,
): Response {
  if (outcome.isErr()) return operatorOfficialSelectionFailureToHttp(outcome.error);
  return jsonResponse(toOfficialSelectionCommandResponse(outcome.value));
}

// Older clients validate closed enums: the #356 values are sent only when asked for.
function vocabularyOf(query: OfficialSelectionIncludeQuery): AdministrativeVocabulary {
  return { administrative: query.include === "administrative" };
}

/** Authorized reads and mutations over the composed official-selection commands. */
export function registerOfficialSelectionRoutes(app: Hono, deps: AppDeps): void {
  const secured = createServiceOpenApiRouter(deps);
  const commands = deps.modules.officialSelection;

  secured.openapi(getOperatorOfficialSelectionRoute, async (c) => {
    const params = c.req.valid("param");
    const query = c.req.valid("query");
    const outcome = await commands.get.execute({
      actorId: c.get("actorId"),
      organizationId: asOrganizationId(params.organizationId),
      encounterId: asEncounterId(params.encounterId),
    });
    if (outcome.isErr()) return operatorOfficialSelectionFailureToHttp(outcome.error);
    return jsonResponse(toOfficialSelectionViewDto(outcome.value, vocabularyOf(query)));
  });

  secured.openapi(listCompetitionDisputesRoute, async (c) => {
    const params = c.req.valid("param");
    const list = await deps.modules.listCompetitionDisputes.execute({
      actorId: c.get("actorId"),
      organizationId: asOrganizationId(params.organizationId),
      competitionId: asCompetitionId(params.competitionId),
    });
    if (!list) {
      return apiErrorResponse(404, {
        code: "competitions.not_found",
        messageKey: "errors.competitions.not_found",
      });
    }
    return jsonResponse(toCompetitionDisputesDto(list));
  });

  secured.openapi(reviewMatchDisputeRoute, async (c) => {
    const body = c.req.valid("json");
    const params = c.req.valid("param");
    return operatorCommandResponse(
      await commands.reviewDispute.execute({
        ...operatorCommandScope(c, params.organizationId, params.encounterId, body),
        reason: body.reason,
      }),
    );
  });

  secured.openapi(resolveMatchDisputeRoute, async (c) => {
    const body = c.req.valid("json");
    const params = c.req.valid("param");
    return operatorCommandResponse(
      await commands.resolveDispute.execute({
        ...operatorCommandScope(c, params.organizationId, params.encounterId, body),
        reason: body.reason,
        decision: body.decision,
      }),
    );
  });

  secured.openapi(recordAdministrativeResultRoute, async (c) => {
    const body = c.req.valid("json");
    const params = c.req.valid("param");
    return operatorCommandResponse(
      await commands.recordAdministrativeResult.execute({
        ...operatorCommandScope(c, params.organizationId, params.encounterId, body),
        kind: body.kind,
        winningTeamId: body.winningTeamId === null ? null : asTeamId(body.winningTeamId),
        slots: body.slots,
        reason: body.reason,
        confirmed: body.confirmed,
        acknowledgeIntegrityFlags: body.acknowledgeIntegrityFlags,
        origin: body.origin ?? null,
      }),
    );
  });

  secured.openapi(getTeamOfficialSelectionRoute, async (c) => {
    const query = c.req.valid("query");
    const params = c.req.valid("param");
    const outcome = await commands.get.execute({
      actorId: c.get("actorId"),
      organizationId: asOrganizationId(params.organizationId),
      encounterId: asEncounterId(params.encounterId),
      actingTeamId: asTeamId(query.actingTeamId),
    });
    if (outcome.isErr()) return teamOfficialSelectionFailureToHttp(outcome.error);
    return jsonResponse(toOfficialSelectionViewDto(outcome.value, vocabularyOf(query)));
  });

  secured.openapi(proposeOfficialSelectionRoute, async (c) => {
    const body = c.req.valid("json");
    const params = c.req.valid("param");
    return commandResponse(
      await commands.propose.execute({
        ...commandScope(c, params.organizationId, params.encounterId, body),
        selections: body.selections,
      }),
    );
  });

  secured.openapi(confirmOfficialSelectionRoute, async (c) => {
    const body = c.req.valid("json");
    const params = c.req.valid("param");
    return commandResponse(
      await commands.confirm.execute({
        ...commandScope(c, params.organizationId, params.encounterId, body),
        proposalId: params.proposalId,
      }),
    );
  });

  secured.openapi(rejectOfficialSelectionRoute, async (c) => {
    const body = c.req.valid("json");
    const params = c.req.valid("param");
    return commandResponse(
      await commands.reject.execute({
        ...commandScope(c, params.organizationId, params.encounterId, body),
        proposalId: params.proposalId,
        reason: body.reason,
      }),
    );
  });

  secured.openapi(proposeAlternativeOfficialSelectionRoute, async (c) => {
    const body = c.req.valid("json");
    const params = c.req.valid("param");
    return commandResponse(
      await commands.proposeAlternative.execute({
        ...commandScope(c, params.organizationId, params.encounterId, body),
        proposalId: params.proposalId,
        selections: body.selections,
        reason: body.reason,
      }),
    );
  });

  secured.openapi(openMatchDisputeRoute, async (c) => {
    const body = c.req.valid("json");
    const params = c.req.valid("param");
    return commandResponse(
      await commands.openDispute.execute({
        ...commandScope(c, params.organizationId, params.encounterId, body),
        reason: body.reason,
      }),
    );
  });

  secured.openapi(voidOfficialResultRoute, async (c) => {
    const { officialResultId } = c.req.valid("param");
    const query = c.req.valid("query");
    const body = c.req.valid("json");
    const outcome = await deps.modules.voidOfficialResultAndUnproject.execute({
      actorId: c.get("actorId"),
      officialResultId,
      reason: body.reason,
    });
    if (outcome.isErr())
      return failureToHttp(
        outcome.error,
        outcome.error.code === "results.official_result_forbidden"
          ? 403
          : outcome.error.code === "scheduling.advancement_not_reversible"
            ? 409
            : 404,
      );
    return jsonResponse(toApprovedResultDto(outcome.value, vocabularyOf(query)));
  });
  app.route("/", secured);
}
