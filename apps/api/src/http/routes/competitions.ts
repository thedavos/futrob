import { z } from "zod";
import type { Hono } from "hono";
import type { ListOrganizationCompetitionsResponse } from "@futrob/api-contracts";
import {
  DEFAULT_CURSOR_PAGE_LIMIT,
  applyToCompetitionResponseSchema,
  getMyCompetitionApplicationResponseSchema,
  createCompetitionDraftResponseSchema,
  exploreCompetitionsResponseSchema,
  getCompetitionDraftResponseSchema,
  getExploreCompetitionResponseSchema,
  listAccessibleCompetitionsResponseSchema,
  listOrganizationCompetitionsResponseSchema,
  listOrganizationTeamsResponseSchema,
  openCompetitionsResponseSchema,
  updateCompetitionCoverResponseSchema,
  updateCompetitionDraftResponseSchema,
  updateCompetitionExploreListingResponseSchema,
} from "@futrob/api-contracts";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { TEAM_PERMISSION } from "@futrob/teams";
import { asCompetitionId, asOrganizationId, asTeamId } from "@futrob/shared-kernel";
import type { AppDeps } from "@/app.ts";
import { apiErrorResponse, failureToHttp } from "@/http/errors.ts";
import { createBffOpenApiRouter, createServiceOpenApiRouter } from "@/http/openapi/router.ts";
import {
  applyToCompetitionRoute,
  createCompetitionDraftRoute,
  exploreCompetitionsRoute,
  getCompetitionDraftRoute,
  getExploreCompetitionRoute,
  getMyCompetitionApplicationRoute,
  listAccessibleCompetitionsRoute,
  listOpenCompetitionsAnonymouslyRoute,
  listOrganizationCompetitionsRoute,
  updateCompetitionCoverRoute,
  updateCompetitionDraftRoute,
  updateCompetitionExploreListingRoute,
} from "@/http/openapi/routes/competitions.ts";
import { listOrganizationTeamsRoute } from "@/http/openapi/routes/teams.ts";
import {
  competitionDraftDto,
  competitionDto,
  exploreCompetitionDto,
  exploreCompetitionDetailDto,
} from "@/http/mappers/competition.ts";
import { teamDto } from "@/http/mappers/team.ts";
import {
  competitionApplicationDto,
  competitionEntryDto,
} from "@/http/mappers/competition-entry.ts";
import { registerCompetitionStatisticsRoutes } from "@/http/routes/competition-statistics.ts";
import {
  decodeCursorToken,
  encodeCursorToken,
  invalidCursorResponse,
} from "@/http/routes/cursor-pagination.ts";
import { jsonResponse } from "@/utils/http-response.ts";
import { requireApiPermission } from "@/http/require-api-permission.ts";

const organizationTeamCursorSchema = z.object({
  v: z.literal(1),
  organizationId: z.string().min(1),
  name: z.string(),
  id: z.string().min(1),
});

/**
 * Actor-free list of open competitions for the signed-out landing, called by the web BFF with the
 * service secret. Mount before any `createServiceOpenApiRouter`, whose `*` middleware would
 * demand an actor.
 */
export function registerPublicCompetitionRoutes(app: Hono, deps: AppDeps): void {
  const internal = createBffOpenApiRouter(deps);
  internal.openapi(listOpenCompetitionsAnonymouslyRoute, async (c) => {
    const { q, platform, limit } = c.req.valid("query");
    const page = await deps.modules.competitions.explore.list({
      status: "registration",
      q,
      platform,
      sort: "updated-desc",
      limit,
    });
    return jsonResponse(
      openCompetitionsResponseSchema.parse({ items: page.items.map(exploreCompetitionDto) }),
    );
  });
  app.route("/", internal);
}

export function registerCompetitionRoutes(app: Hono, deps: AppDeps): void {
  const secured = createServiceOpenApiRouter(deps);

  secured.openapi(exploreCompetitionsRoute, async (c) => {
    const page = await deps.modules.competitions.explore.list(c.req.valid("query"));
    return jsonResponse(
      exploreCompetitionsResponseSchema.parse({
        items: page.items.map(exploreCompetitionDto),
        total: page.total,
        nextCursor: page.nextCursor,
      }),
    );
  });

  secured.openapi(getExploreCompetitionRoute, async (c) => {
    const result = await deps.modules.competitions.explore.get(
      asCompetitionId(c.req.valid("param").competitionId),
    );
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(
      getExploreCompetitionResponseSchema.parse(exploreCompetitionDetailDto(result.value)),
    );
  });

  secured.openapi(getMyCompetitionApplicationRoute, async (c) => {
    const application = await deps.modules.competitionApplications.mine({
      actorId: c.get("actorId"),
      competitionId: asCompetitionId(c.req.valid("param").competitionId),
    });
    return jsonResponse(
      getMyCompetitionApplicationResponseSchema.parse({
        application: application ? competitionApplicationDto(application) : null,
      }),
    );
  });

  secured.openapi(applyToCompetitionRoute, async (c) => {
    const parsed = c.req.valid("json");
    const result = await deps.modules.competitionApplications.apply({
      actorId: c.get("actorId"),
      competitionId: asCompetitionId(c.req.valid("param").competitionId),
      teamName: parsed.teamName,
      creationKey: parsed.creationKey,
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(
      applyToCompetitionResponseSchema.parse(competitionApplicationDto(result.value)),
      201,
    );
  });

  secured.openapi(listAccessibleCompetitionsRoute, async (c) => {
    const competitions = await deps.modules.authorization.listAccessibleCompetitions.execute({
      actorId: c.get("actorId"),
    });
    return jsonResponse(
      listAccessibleCompetitionsResponseSchema.parse({
        competitions: competitions.map((item) => ({
          competition: competitionDto(item.competition),
          role: item.role,
        })),
      }),
    );
  });

  secured.openapi(listOrganizationCompetitionsRoute, async (c) => {
    const actorId = c.get("actorId");
    const organizationId = asOrganizationId(c.req.valid("param").organizationId);
    const query = c.req.valid("query");
    const forbidden = await requireApiPermission(deps, {
      actorId,
      permission: COMPETITION_PERMISSION.read,
      scope: { organizationId },
    });
    if (forbidden) return forbidden;

    const [competitions, teamsReadDecision] = await Promise.all([
      deps.modules.competitions.listByOrganization.execute({ organizationId }),
      deps.modules.authorization.port.decide({
        actorId,
        permission: TEAM_PERMISSION.read,
        scope: { organizationId },
      }),
    ]);

    const [organizationTeamsCount, participantsDecisions] = await Promise.all([
      teamsReadDecision.allowed
        ? deps.modules.teams.repositories.teams.countByOrganization
          ? deps.modules.teams.repositories.teams.countByOrganization(organizationId)
          : deps.modules.teams.listByOrganization
              .execute({ organizationId })
              .then((teams) => teams.length)
        : Promise.resolve(undefined),
      competitions.length > 0
        ? deps.modules.authorization.port.decideEach({
            actorId,
            permission: COMPETITION_PERMISSION.participantsRead,
            scopes: competitions.map((competition) => ({
              organizationId,
              competitionId: competition.id,
            })),
          })
        : Promise.resolve([]),
    ]);

    const allowedParticipantCompIds = competitions
      .filter((_, index) => participantsDecisions[index]?.allowed === true)
      .map((competition) => competition.id);
    const allowedParticipantCompSet = new Set(allowedParticipantCompIds);

    const allEntries =
      allowedParticipantCompIds.length > 0
        ? deps.modules.competitions.entryRepository.listByCompetitions
          ? await deps.modules.competitions.entryRepository.listByCompetitions(
              organizationId,
              allowedParticipantCompIds,
            )
          : (
              await Promise.all(
                allowedParticipantCompIds.map((competitionId) =>
                  deps.modules.competitions.listParticipants.execute({
                    organizationId,
                    competitionId,
                  }),
                ),
              )
            ).flat()
        : [];

    const entriesByCompetition = new Map<string, typeof allEntries>();
    for (const entry of allEntries) {
      const bucket = entriesByCompetition.get(entry.competitionId);
      if (bucket) {
        entriesByCompetition.set(entry.competitionId, [...bucket, entry]);
      } else {
        entriesByCompetition.set(entry.competitionId, [entry]);
      }
    }

    const competitionsWire = competitions.map((competition) => {
      const base = competitionDto(competition);
      if (!allowedParticipantCompSet.has(competition.id)) return base;
      const entries = entriesByCompetition.get(competition.id) ?? [];
      let approvedTeamsCount = 0;
      let pendingTeamsCount = 0;
      for (const entry of entries) {
        if (entry.status === "approved") approvedTeamsCount += 1;
        else if (entry.status === "pending") pendingTeamsCount += 1;
      }
      return {
        ...base,
        approvedTeamsCount,
        pendingTeamsCount,
      };
    });

    const participantsByCompetition =
      query.include === "participants"
        ? competitions.map((competition) =>
            allowedParticipantCompSet.has(competition.id)
              ? {
                  competitionId: competition.id,
                  status: "ready" as const,
                  participants: (entriesByCompetition.get(competition.id) ?? []).map(
                    competitionEntryDto,
                  ),
                }
              : {
                  competitionId: competition.id,
                  status: "forbidden" as const,
                },
          )
        : undefined;

    const payload: ListOrganizationCompetitionsResponse = {
      competitions: competitionsWire,
    };
    if (organizationTeamsCount !== undefined) {
      payload.organizationTeamsCount = organizationTeamsCount;
    }
    if (participantsByCompetition !== undefined) {
      payload.participantsByCompetition = participantsByCompetition;
    }

    return jsonResponse(listOrganizationCompetitionsResponseSchema.parse(payload));
  });

  secured.openapi(createCompetitionDraftRoute, async (c) => {
    const organizationId = asOrganizationId(c.req.valid("param").organizationId);
    const result = await deps.modules.competitions.createDraft.execute({
      organizationId,
      actorId: c.get("actorId"),
      ...c.req.valid("json"),
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(
      createCompetitionDraftResponseSchema.parse(competitionDraftDto(result.value)),
      201,
    );
  });

  secured.openapi(updateCompetitionCoverRoute, async (c) => {
    const params = c.req.valid("param");
    const result = await deps.modules.competitions.updateCover.execute({
      actorId: c.get("actorId"),
      organizationId: asOrganizationId(params.organizationId),
      competitionId: asCompetitionId(params.competitionId),
      cover: c.req.valid("json").cover,
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(
      updateCompetitionCoverResponseSchema.parse(competitionDraftDto(result.value)),
    );
  });

  secured.openapi(updateCompetitionExploreListingRoute, async (c) => {
    const params = c.req.valid("param");
    const result = await deps.modules.competitions.updateExploreListing.execute({
      actorId: c.get("actorId"),
      organizationId: asOrganizationId(params.organizationId),
      competitionId: asCompetitionId(params.competitionId),
      exploreListing: c.req.valid("json").exploreListing,
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(
      updateCompetitionExploreListingResponseSchema.parse(competitionDraftDto(result.value)),
    );
  });

  secured.openapi(listOrganizationTeamsRoute, async (c) => {
    const params = c.req.valid("param");
    const query = c.req.valid("query");
    const organizationId = asOrganizationId(params.organizationId);
    const forbidden = await requireApiPermission(deps, {
      actorId: c.get("actorId"),
      permission: TEAM_PERMISSION.read,
      scope: { organizationId },
    });
    if (forbidden) return forbidden;
    const isPaginated = query.limit !== undefined || query.cursor !== undefined;
    if (isPaginated && deps.modules.teams.repositories.teams.listByOrganizationPage) {
      let after: { readonly name: string; readonly id: ReturnType<typeof asTeamId> } | undefined;
      if (query.cursor !== undefined) {
        const parsed = decodeCursorToken(query.cursor, organizationTeamCursorSchema);
        if (!parsed || parsed.organizationId !== params.organizationId) {
          return invalidCursorResponse();
        }
        after = { name: parsed.name, id: asTeamId(parsed.id) };
      }
      const page = await deps.modules.teams.repositories.teams.listByOrganizationPage(
        organizationId,
        { limit: query.limit ?? DEFAULT_CURSOR_PAGE_LIMIT, after },
      );
      const last = page.items.at(-1);
      const nextCursor =
        page.hasMore && last
          ? encodeCursorToken({
              v: 1,
              organizationId: params.organizationId,
              name: last.name,
              id: last.id,
            })
          : null;
      return jsonResponse(
        listOrganizationTeamsResponseSchema.parse({
          teams: page.items.map(teamDto),
          nextCursor,
        }),
      );
    }
    const teams = await deps.modules.teams.listByOrganization.execute({ organizationId });
    return jsonResponse(listOrganizationTeamsResponseSchema.parse({ teams: teams.map(teamDto) }));
  });

  secured.openapi(getCompetitionDraftRoute, async (c) => {
    const params = c.req.valid("param");
    const organizationId = asOrganizationId(params.organizationId);
    const competitionId = asCompetitionId(params.competitionId);
    const forbidden = await requireApiPermission(deps, {
      actorId: c.get("actorId"),
      permission: COMPETITION_PERMISSION.read,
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
    return jsonResponse(getCompetitionDraftResponseSchema.parse(competitionDraftDto(draft)));
  });

  registerCompetitionStatisticsRoutes(secured, deps);

  secured.openapi(updateCompetitionDraftRoute, async (c) => {
    const params = c.req.valid("param");
    const organizationId = asOrganizationId(params.organizationId);
    const competitionId = asCompetitionId(params.competitionId);
    const result = await deps.modules.competitions.updateDraft.execute({
      actorId: c.get("actorId"),
      organizationId,
      competitionId,
      ...c.req.valid("json"),
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(
      updateCompetitionDraftResponseSchema.parse(competitionDraftDto(result.value)),
    );
  });

  app.route("/", secured);
}
