import { paymentCommandSchema } from "@futrob/api-contracts";
import { createFileRoute } from "@tanstack/react-router";
import {
  createAuthenticatedProductApiClient,
  productApiBffErrorResponse,
  productApiBffErrorResponseForError,
} from "@/context/create-authenticated-product-api-client.ts";
import { jsonResponse } from "@/shared/infrastructure/http/api-response.ts";

export const Route = createFileRoute("/api/v1/organizations/$organizationId/billing/payments")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        try {
          if (
            !request.headers.get("content-type")?.startsWith("application/json") ||
            (request.headers.has("origin") &&
              request.headers.get("origin") !== new URL(request.url).origin)
          )
            return new Response(null, { status: 403 });
          const json: unknown = await request.json().catch(() => null);
          const parsed = paymentCommandSchema.safeParse(json);
          if (!parsed.success) {
            return jsonResponse(
              {
                code: "api.validation_error",
                messageKey: "errors.api.validation_error",
                details: { issues: parsed.error.issues },
              },
              400,
            );
          }
          const { client } = await createAuthenticatedProductApiClient(request);
          return jsonResponse(
            await client.billing.payment(params.organizationId, parsed.data, {
              signal: request.signal,
            }),
          );
        } catch (error) {
          if (!(error instanceof Error)) return productApiBffErrorResponse({ kind: "unexpected" });
          return productApiBffErrorResponseForError(error);
        }
      },
    },
  },
});
