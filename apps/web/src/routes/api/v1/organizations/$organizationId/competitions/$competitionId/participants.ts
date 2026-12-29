import { createFileRoute } from "@tanstack/react-router";
import {
  competitionParticipantInputSchema,
  listCompetitionParticipantsQuerySchema,
} from "@futrob/api-contracts";
import {
  createAuthenticatedProductApiClient,
  productApiBffErrorResponse,
  productApiBffErrorResponseForError,
} from "@/context/create-authenticated-product-api-client.ts";
import {
  apiErrorResponse,
  jsonResponse,
  queryRecord,
} from "@/shared/infrastructure/http/api-response.ts";
import { setBffLogPathTemplate } from "@/shared/infrastructure/http/request-correlation.ts";

const COMPETITION_PARTICIPANTS_BFF_ROUTE_TEMPLATE =
  "/api/v1/organizations/:organizationId/competitions/:competitionId/participants";

export const Route = createFileRoute(
  "/api/v1/organizations/$organizationId/competitions/$competitionId/participants",
)({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        setBffLogPathTemplate(request, COMPETITION_PARTICIPANTS_BFF_ROUTE_TEMPLATE);
        try {
          const parsed = listCompetitionParticipantsQuerySchema.safeParse(
            queryRecord(new URL(request.url)),
          );
          if (!parsed.success) {
            return apiErrorResponse(400, {
              code: "api.validation_error",
              messageKey: "errors.api.validation_error",
              details: { issues: parsed.error.issues },
            });
          }
          const { client } = await createAuthenticatedProductApiClient(request);
          return jsonResponse(
            await client.competitions.listParticipants(
              params.organizationId,
              params.competitionId,
              parsed.data,
            ),
          );
        } catch (error) {
          if (!(error instanceof Error)) {
            return productApiBffErrorResponse({ kind: "unexpected" });
          }
          return productApiBffErrorResponseForError(error);
        }
      },
      POST: async ({ request, params }) => {
        try {
          const parsed = competitionParticipantInputSchema.safeParse(
            await request.json().catch(() => null),
          );
          if (!parsed.success)
            return apiErrorResponse(400, {
              code: "api.validation_error",
              messageKey: "errors.api.validation_error",
              details: { issues: parsed.error.issues },
            });
          const { client } = await createAuthenticatedProductApiClient(request);
          return jsonResponse(
            await client.competitions.addParticipant(
              params.organizationId,
              params.competitionId,
              parsed.data,
            ),
            201,
          );
        } catch (error) {
          if (!(error instanceof Error)) {
            return productApiBffErrorResponse({ kind: "unexpected" });
          }
          return productApiBffErrorResponseForError(error);
        }
      },
    },
  },
});
