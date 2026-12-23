import { createFileRoute } from "@tanstack/react-router";
import { confirmPublicAccountDeletionRequestSchema } from "@futrob/api-contracts";
import {
  createAnonymousProductApiClient,
  productApiBffErrorResponse,
  productApiBffErrorResponseForError,
} from "@/context/create-authenticated-product-api-client.ts";
import { apiErrorResponse, jsonResponse } from "@/shared/infrastructure/http/api-response.ts";
import { BFF_RATE_LIMIT_POLICY } from "@/shared/infrastructure/rate-limit/bff-rate-limiter.ts";
import { enforceBffRateLimit } from "@/shared/infrastructure/rate-limit/enforce-bff-rate-limit.ts";

/**
 * Signed-out account deletion ownership confirmation (ADR-0030 / LEGAL-01).
 * Consumes the emailed single-use token and schedules deletion through the standard flow.
 */
export const Route = createFileRoute("/api/v1/public/account-deletion/confirm")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const { client, requestId } = await createAnonymousProductApiClient(request);
          const rejection = await enforceBffRateLimit({
            request,
            actorId: null,
            requestId,
            policy: BFF_RATE_LIMIT_POLICY.publicAccountDeletion,
          });
          if (rejection) return rejection;
          const json: unknown = await request.json().catch(() => null);
          const parsed = confirmPublicAccountDeletionRequestSchema.safeParse(json);
          if (!parsed.success) {
            return apiErrorResponse(400, {
              code: "api.validation_error",
              messageKey: "errors.api.validation_error",
              details: { issues: parsed.error.issues },
            });
          }
          return jsonResponse(await client.identity.confirmPublicAccountDeletion(parsed.data));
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
