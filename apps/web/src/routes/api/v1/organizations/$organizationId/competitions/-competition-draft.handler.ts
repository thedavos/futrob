import { competitionTeamManagementListQuerySchema } from "@futrob/api-contracts";
import { handleAuthenticatedBff, type BffHandlerDeps } from "@/context/bff-route-handler.ts";
import { apiErrorResponse } from "@/shared/infrastructure/http/api-response.ts";
import { setBffLogPathTemplate } from "@/shared/infrastructure/http/request-correlation.ts";

export const COMPETITION_DRAFT_BFF_ROUTE_TEMPLATE =
  "/api/v1/organizations/:organizationId/competitions/:competitionId";

export const COMPETITION_TEAM_MANAGEMENT_BFF_ROUTE_TEMPLATE =
  "/api/v1/organizations/:organizationId/competitions/:competitionId/team-management";

/** Organization-scoped competition detail; unauthorized and missing scopes both answer 404. */
export function handleGetCompetitionDraftBff(
  request: Request,
  params: { readonly organizationId: string; readonly competitionId: string },
  deps?: BffHandlerDeps,
): Promise<Response> {
  setBffLogPathTemplate(request, COMPETITION_DRAFT_BFF_ROUTE_TEMPLATE);
  return handleAuthenticatedBff(
    request,
    {
      execute: ({ client }) =>
        client.competitions.getDraft(params.organizationId, params.competitionId),
    },
    deps,
  );
}

/** Competition team-management list; invisible competition scopes answer 404 via the product API. */
export function handleListCompetitionTeamManagementBff(
  request: Request,
  params: { readonly organizationId: string; readonly competitionId: string },
  deps?: BffHandlerDeps,
): Promise<Response> {
  setBffLogPathTemplate(request, COMPETITION_TEAM_MANAGEMENT_BFF_ROUTE_TEMPLATE);
  const parsed = competitionTeamManagementListQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!parsed.success) {
    return Promise.resolve(
      apiErrorResponse(400, {
        code: "api.validation_error",
        messageKey: "errors.api.validation_error",
        details: { issues: parsed.error.issues },
      }),
    );
  }
  return handleAuthenticatedBff(
    request,
    {
      execute: ({ client }) =>
        client.teams.listCompetitionManagement(
          params.organizationId,
          params.competitionId,
          parsed.data,
        ),
    },
    deps,
  );
}
