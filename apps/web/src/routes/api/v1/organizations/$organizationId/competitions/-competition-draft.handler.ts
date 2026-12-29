import { handleAuthenticatedBff, type BffHandlerDeps } from "@/context/bff-route-handler.ts";
import { setBffLogPathTemplate } from "@/shared/infrastructure/http/request-correlation.ts";

export const COMPETITION_DRAFT_BFF_ROUTE_TEMPLATE =
  "/api/v1/organizations/:organizationId/competitions/:competitionId";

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
