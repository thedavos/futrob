import { getMyStatisticsQuerySchema } from "@futrob/api-contracts";
import { createFileRoute } from "@tanstack/react-router";
import { privateConditionalRead } from "@/shared/infrastructure/http/conditional-response.ts";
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

export const Route = createFileRoute("/api/v1/players/me/statistics")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const parsed = getMyStatisticsQuerySchema.safeParse(queryRecord(new URL(request.url)));
          if (!parsed.success) {
            return apiErrorResponse(400, {
              code: "api.validation_error",
              messageKey: "errors.api.validation_error",
              details: { issues: parsed.error.issues },
            });
          }

          const { client } = await createAuthenticatedProductApiClient(request);
          return await privateConditionalRead(
            request,
            jsonResponse(await client.statistics.getMyStatistics(parsed.data)),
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
