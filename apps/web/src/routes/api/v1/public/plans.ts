import { createFileRoute } from "@tanstack/react-router";
import {
  createAnonymousProductApiClient,
  productApiBffErrorResponse,
  productApiBffErrorResponseForError,
} from "@/context/create-authenticated-product-api-client.ts";
import { jsonResponse } from "@/shared/infrastructure/http/api-response.ts";
import {
  publicReadCacheKey,
  servePublicRead,
} from "@/shared/infrastructure/http/public-read-cache.ts";

/**
 * Same-origin read of the public plan catalog (no actor): onboarding gates formats with it.
 * Successful answers are cached at the edge with the product API's public policy.
 */
export const Route = createFileRoute("/api/v1/public/plans")({
  server: {
    handlers: {
      GET: ({ request }) =>
        servePublicRead({
          request,
          cacheKey: publicReadCacheKey(request),
          load: async () => {
            try {
              const { client } = await createAnonymousProductApiClient(request);
              return jsonResponse(await client.billing.listPublicPlans());
            } catch (error) {
              if (!(error instanceof Error)) {
                return productApiBffErrorResponse({ kind: "unexpected" });
              }
              return productApiBffErrorResponseForError(error);
            }
          },
        }),
    },
  },
});
