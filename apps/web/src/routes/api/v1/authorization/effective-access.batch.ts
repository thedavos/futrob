import { createFileRoute } from "@tanstack/react-router";
import {
  effectiveAccessBatchRequestSchema,
  effectiveAccessBatchResponseSchema,
} from "@futrob/api-contracts";
import {
  createAuthenticatedProductApiClient,
  productApiBffErrorResponse,
  productApiBffErrorResponseForError,
} from "@/context/create-authenticated-product-api-client.ts";
import { apiErrorResponse, jsonResponse } from "@/shared/infrastructure/http/api-response.ts";

export const Route = createFileRoute("/api/v1/authorization/effective-access/batch")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const parsed = effectiveAccessBatchRequestSchema.safeParse(
            await request.json().catch(() => null),
          );
          if (!parsed.success) {
            return apiErrorResponse(400, {
              code: "api.validation_error",
              messageKey: "errors.api.validation_error",
              details: { issues: parsed.error.issues },
            });
          }
          const { client } = await createAuthenticatedProductApiClient(request);
          const body = await client.authorization.getEffectiveAccessBatch(parsed.data.requests);
          return jsonResponse(effectiveAccessBatchResponseSchema.parse(body));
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
