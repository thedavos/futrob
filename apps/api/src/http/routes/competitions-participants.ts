import { z } from "zod";
import type { Hono } from "hono";
import {
  acceptCompetitionInvitationResponseSchema,
  createInvitationResponseSchema,
  listCompetitionParticipantsResponseSchema,
  addCompetitionParticipantResponseSchema,
  publishCompetitionResponseSchema,
  competitionRegistrationResponseSchema,
  competitionLifecycleResponseSchema,
  registerTeamEntryResponseSchema,
} from "@futrob/api-contracts";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import {
  asCompetitionId,
  asOrganizationId,
  asTeamId,
  compareTime,
  type ActorId,
} from "@futrob/shared-kernel";
import type { AppDeps } from "@/app.ts";
import { apiErrorResponse, failureToHttp } from "@/http/errors.ts";
import { createServiceOpenApiRouter } from "@/http/openapi/router.ts";
import {
  acceptCompetitionInvitationRoute,
  addCompetitionParticipantRoute,
  approveTeamEntryRoute,
  archiveCompetitionRoute,
  closeCompetitionRegistrationRoute,
  deleteCompetitionDraftRoute,
  finishCompetitionRoute,
  pauseCompetitionRoute,
  resumeCompetitionRoute,
  createCompetitionInvitationRoute,
  listCompetitionParticipantsRoute,
  openCompetitionRegistrationRoute,
  publishCompetitionRoute,
  registerTeamEntryRoute,
  rejectTeamEntryRoute,
  removeCompetitionParticipantRoute,
} from "@/http/openapi/routes/competitions.ts";
import { competitionDraftDto } from "@/http/mappers/competition.ts";
import { competitionEntryDto } from "@/http/mappers/competition-entry.ts";
import {
  compareLex,
  decodeCursorToken,
  encodeCursorToken,
  invalidCursorResponse,
  paginateOrderedItems,
} from "@/http/routes/cursor-pagination.ts";
import { jsonResponse } from "@/utils/http-response.ts";
import { requireApiPermission } from "@/http/require-api-permission.ts";
import { requireCompetitionReadPermission } from "@/http/routes/competition-read-visibility.ts";

const competitionParticipantCursorSchema = z.object({
  v: z.literal(1),
  organizationId: z.string().min(1),
  competitionId: z.string().min(1),
  createdAt: z.string().datetime(),
  id: z.string().min(1),
});

export function registerCompetitionParticipantRoutes(app: Hono, deps: AppDeps): void {
  const secured = createServiceOpenApiRouter(deps);

  secured.openapi(listCompetitionParticipantsRoute, async (c) => {
    const params = c.req.valid("param");
    const query = c.req.valid("query");
    const organizationId = asOrganizationId(params.organizationId);
    const competitionId = asCompetitionId(params.competitionId);
    const refused = await requireCompetitionReadPermission(deps, {
      actorId: c.get("actorId"),
      organizationId,
      competitionId,
      permission: COMPETITION_PERMISSION.participantsRead,
    });
    if (refused) return refused;
    const participants = await deps.modules.competitions.listParticipants.execute({
      organizationId,
      competitionId,
    });
    const ordered = [...participants].sort(
      (left, right) =>
        compareTime(left.createdAt, right.createdAt) || compareLex(left.id, right.id),
    );
    const page = paginateOrderedItems({
      items: ordered,
      limit: query.limit,
      cursor: query.cursor,
      keyOf: (entry) => ({ createdAt: entry.createdAt, id: entry.id }),
      compareKey: (left, right) =>
        compareTime(left.createdAt, right.createdAt) || compareLex(left.id, right.id),
      decodeCursor: (raw) => {
        const parsed = decodeCursorToken(raw, competitionParticipantCursorSchema);
        if (
          !parsed ||
          parsed.organizationId !== params.organizationId ||
          parsed.competitionId !== params.competitionId
        ) {
          return null;
        }
        return { createdAt: new Date(parsed.createdAt), id: parsed.id };
      },
      encodeCursor: (key) =>
        encodeCursorToken({
          v: 1,
          organizationId: params.organizationId,
          competitionId: params.competitionId,
          createdAt: key.createdAt.toISOString(),
          id: key.id,
        }),
    });
    if (page.kind === "invalid_cursor") return invalidCursorResponse();
    const participantDtos = page.items.map(competitionEntryDto);
    return jsonResponse(
      listCompetitionParticipantsResponseSchema.parse(
        page.kind === "paginated"
          ? { participants: participantDtos, nextCursor: page.nextCursor }
          : { participants: participantDtos },
      ),
    );
  });

  secured.openapi(addCompetitionParticipantRoute, async (c) => {
    const parsed = c.req.valid("json");
    const params = c.req.valid("param");
    const organizationId = asOrganizationId(params.organizationId);
    const competitionId = asCompetitionId(params.competitionId);
    const forbidden = await requireApiPermission(deps, {
      actorId: c.get("actorId"),
      permission: COMPETITION_PERMISSION.participantsManage,
      scope: { organizationId, competitionId },
    });
    if (forbidden) return forbidden;
    const result = await deps.modules.transaction.runInTransaction(async () => {
      if (parsed.kind === "existing-team") {
        const team = await deps.modules.teams.getTeam.execute({
          organizationId,
          teamId: asTeamId(parsed.teamId),
        });
        if (!team) return null;
        return deps.modules.activityCommands.registerTeamEntry.execute({
          actorId: c.get("actorId"),
          organizationId,
          competitionId,
          teamId: team.id,
          approved: true,
        });
      }
      const team = await deps.modules.teams.createTeam.execute({
        organizationId,
        actorId: c.get("actorId"),
        name: parsed.name,
        creationKey: parsed.creationKey,
      });
      if (!team.isOk()) return team;
      return deps.modules.activityCommands.registerTeamEntry.execute({
        actorId: c.get("actorId"),
        organizationId,
        competitionId,
        teamId: team.value.id,
        creationKey: `${competitionId}:${parsed.creationKey}`,
        approved: true,
      });
    });
    if (!result)
      return apiErrorResponse(404, {
        code: "teams.not_found",
        messageKey: "errors.teams.not_found",
      });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(
      addCompetitionParticipantResponseSchema.parse(competitionEntryDto(result.value)),
      201,
    );
  });

  secured.openapi(removeCompetitionParticipantRoute, async (c) => {
    const params = c.req.valid("param");
    const result = await deps.modules.activityCommands.removeParticipant.execute({
      actorId: c.get("actorId"),
      organizationId: asOrganizationId(params.organizationId),
      competitionId: asCompetitionId(params.competitionId),
      entryId: params.entryId,
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return new Response(null, { status: 204 });
  });

  secured.openapi(publishCompetitionRoute, async (c) => {
    const params = c.req.valid("param");
    const result = await deps.modules.activityCommands.publishCompetition.execute({
      actorId: c.get("actorId"),
      organizationId: asOrganizationId(params.organizationId),
      competitionId: asCompetitionId(params.competitionId),
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(publishCompetitionResponseSchema.parse(competitionDraftDto(result.value)));
  });

  secured.openapi(openCompetitionRegistrationRoute, async (c) => {
    const params = c.req.valid("param");
    const result = await deps.modules.transaction.runInTransaction(() =>
      deps.modules.competitions.openRegistration.execute({
        actorId: c.get("actorId"),
        organizationId: asOrganizationId(params.organizationId),
        competitionId: asCompetitionId(params.competitionId),
      }),
    );
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(
      competitionRegistrationResponseSchema.parse(competitionDraftDto(result.value)),
    );
  });

  secured.openapi(closeCompetitionRegistrationRoute, async (c) => {
    const params = c.req.valid("param");
    const result = await deps.modules.transaction.runInTransaction(() =>
      deps.modules.competitions.closeRegistration.execute({
        actorId: c.get("actorId"),
        organizationId: asOrganizationId(params.organizationId),
        competitionId: asCompetitionId(params.competitionId),
      }),
    );
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(
      competitionRegistrationResponseSchema.parse(competitionDraftDto(result.value)),
    );
  });

  const lifecycleTarget = (actorId: ActorId, params: { readonly [key: string]: string }) => ({
    actorId,
    organizationId: asOrganizationId(params.organizationId),
    competitionId: asCompetitionId(params.competitionId),
  });

  for (const [route, command] of [
    [pauseCompetitionRoute, deps.modules.competitionLifecycle.pause],
    [resumeCompetitionRoute, deps.modules.competitionLifecycle.resume],
    [archiveCompetitionRoute, deps.modules.competitionLifecycle.archive],
  ] as const) {
    secured.openapi(route, async (c) => {
      const result = await command.execute(lifecycleTarget(c.get("actorId"), c.req.valid("param")));
      if (!result.isOk()) return failureToHttp(result.error);
      return jsonResponse(
        competitionLifecycleResponseSchema.parse(competitionDraftDto(result.value)),
      );
    });
  }

  secured.openapi(finishCompetitionRoute, async (c) => {
    const body = c.req.valid("json");
    const result = await deps.modules.competitionLifecycle.finish.execute({
      ...lifecycleTarget(c.get("actorId"), c.req.valid("param")),
      confirmUnofficialEncounters: body.confirmUnofficialEncounters,
      reason: body.reason ?? null,
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(
      competitionLifecycleResponseSchema.parse(competitionDraftDto(result.value)),
    );
  });

  secured.openapi(deleteCompetitionDraftRoute, async (c) => {
    const result = await deps.modules.competitionLifecycle.deleteDraft.execute(
      lifecycleTarget(c.get("actorId"), c.req.valid("param")),
    );
    if (!result.isOk()) return failureToHttp(result.error);
    return new Response(null, { status: 204 });
  });

  secured.openapi(createCompetitionInvitationRoute, async (c) => {
    const parsed = c.req.valid("json");
    const params = c.req.valid("param");
    const organizationId = asOrganizationId(params.organizationId);
    const competitionId = asCompetitionId(params.competitionId);
    const forbidden = await requireApiPermission(deps, {
      actorId: c.get("actorId"),
      permission: COMPETITION_PERMISSION.invitationsManage,
      scope: { organizationId, competitionId },
    });
    if (forbidden) return forbidden;
    const draft = await deps.modules.competitions.getDraft.execute({
      organizationId,
      competitionId,
    });
    if (!draft) {
      return apiErrorResponse(404, {
        code: "competitions.not_found",
        messageKey: "errors.competitions.not_found",
      });
    }
    const result = await deps.modules.organizations.createInvitation.execute({
      organizationId,
      competitionId,
      role: parsed.role,
      invitedByActorId: c.get("actorId"),
      email: parsed.email,
      expiresInMs: parsed.expiresInMs,
      redeemPolicy: parsed.redeemPolicy,
      maxRedemptions: parsed.maxRedemptions,
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(
      createInvitationResponseSchema.parse({
        ...result.value,
        competitionId,
        expiresAt: result.value.expiresAt.toISOString(),
      }),
      201,
    );
  });

  secured.openapi(registerTeamEntryRoute, async (c) => {
    const params = c.req.valid("param");
    const organizationId = asOrganizationId(params.organizationId);
    const competitionId = asCompetitionId(params.competitionId);
    const parsed = c.req.valid("json");

    const team = await deps.modules.teams.getTeam.execute({
      organizationId,
      teamId: asTeamId(parsed.teamId),
    });
    if (!team) {
      return apiErrorResponse(404, {
        code: "teams.not_found",
        messageKey: "errors.teams.not_found",
      });
    }

    const result = await deps.modules.activityCommands.registerTeamEntry.execute({
      actorId: c.get("actorId"),
      organizationId,
      competitionId,
      teamId: team.id,
      creationKey: parsed.creationKey,
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(
      registerTeamEntryResponseSchema.parse(competitionEntryDto(result.value)),
      201,
    );
  });

  secured.openapi(approveTeamEntryRoute, async (c) => {
    const params = c.req.valid("param");
    const result = await deps.modules.activityCommands.approveTeamEntry.execute({
      actorId: c.get("actorId"),
      organizationId: asOrganizationId(params.organizationId),
      competitionId: asCompetitionId(params.competitionId),
      entryId: params.entryId,
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(registerTeamEntryResponseSchema.parse(competitionEntryDto(result.value)));
  });

  secured.openapi(rejectTeamEntryRoute, async (c) => {
    const params = c.req.valid("param");
    const result = await deps.modules.activityCommands.rejectTeamEntry.execute({
      actorId: c.get("actorId"),
      organizationId: asOrganizationId(params.organizationId),
      competitionId: asCompetitionId(params.competitionId),
      entryId: params.entryId,
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(registerTeamEntryResponseSchema.parse(competitionEntryDto(result.value)));
  });

  secured.openapi(acceptCompetitionInvitationRoute, async (c) => {
    const parsed = c.req.valid("json");
    const result = await deps.modules.competitionInvitations.accept({
      actorId: c.get("actorId"),
      token: parsed.token,
    });
    if (!result.isOk()) {
      return failureToHttp(result.error, invitationClaimConflictStatus(result.error.code));
    }
    const { invitation, competitionId, competitionName } = result.value;
    return jsonResponse(
      acceptCompetitionInvitationResponseSchema.parse({
        ...invitation,
        competitionId,
        competitionName,
        destination: {
          kind: "competition",
          organizationId: invitation.organizationId,
          competitionId,
        },
      }),
    );
  });

  app.route("/", secured);
}

/**
 * The invitation exists but its state does not let this actor redeem it: another actor
 * claimed the single use or the last redemption, or the token is not a competition
 * invitation. 409 tells the client it lost to state, not that the body was malformed;
 * expired and revoked keep the shared 400 mapping.
 */
function invitationClaimConflictStatus(code: string): number | undefined {
  return code === "organizations.invitation_invalid" ||
    code === "organizations.invitation_exhausted"
    ? 409
    : undefined;
}
