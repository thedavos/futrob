import { createFileRoute } from "@tanstack/react-router";
import {
  getMeBootstrapQuerySchema,
  getMeBootstrapResponseSchema,
  permissionSchema,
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

export const Route = createFileRoute("/api/v1/me/bootstrap")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const parsed = getMeBootstrapQuerySchema.safeParse(queryRecord(new URL(request.url)));
          if (!parsed.success) {
            return apiErrorResponse(400, {
              code: "api.validation_error",
              messageKey: "errors.api.validation_error",
              details: { issues: parsed.error.issues },
            });
          }
          const { client } = await createAuthenticatedProductApiClient(request);
          const body = await client.identity.getBootstrap({
            organizationId: parsed.data.organizationId,
            competitionId: parsed.data.competitionId,
            teamId: parsed.data.teamId,
            permissions: parsed.data.permissions?.map((permission) =>
              permissionSchema.parse(permission),
            ),
          });
          return jsonResponse(getMeBootstrapResponseSchema.parse(body));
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
