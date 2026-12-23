import { createFileRoute } from "@tanstack/react-router";
import { initiatePublicAccountDeletionRequestSchema } from "@futrob/api-contracts";
import {
  createAnonymousProductApiClient,
  productApiBffErrorResponse,
  productApiBffErrorResponseForError,
} from "@/context/create-authenticated-product-api-client.ts";
import { apiErrorResponse, jsonResponse } from "@/shared/infrastructure/http/api-response.ts";
import { BFF_RATE_LIMIT_POLICY } from "@/shared/infrastructure/rate-limit/bff-rate-limiter.ts";
import { enforceBffRateLimit } from "@/shared/infrastructure/rate-limit/enforce-bff-rate-limit.ts";

/**
 * Signed-out account deletion initiation (ADR-0030 / LEGAL-01).
 * Protected by IP rate limit (ADR-0034) and returns a uniform 202 anti-enumeration response.
 */
export const Route = createFileRoute("/api/v1/public/account-deletion")({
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
          const parsed = initiatePublicAccountDeletionRequestSchema.safeParse(json);
          if (!parsed.success) {
            return apiErrorResponse(400, {
              code: "api.validation_error",
              messageKey: "errors.api.validation_error",
              details: { issues: parsed.error.issues },
            });
          }
          return jsonResponse(
            await client.identity.initiatePublicAccountDeletion(parsed.data),
            202,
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
