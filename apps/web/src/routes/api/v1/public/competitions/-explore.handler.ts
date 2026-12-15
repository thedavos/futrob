import { openCompetitionsQuerySchema } from "@futrob/api-contracts";
import {
  createAnonymousProductApiClient,
  productApiBffErrorResponse,
  productApiBffErrorResponseForError,
} from "@/context/create-authenticated-product-api-client.ts";
import {
  apiErrorResponse,
  jsonResponse,
  queryRecord,
} from "@/shared/infrastructure/http/api-response.ts";
import {
  publicReadCacheKey,
  servePublicRead,
  type EdgeCache,
} from "@/shared/infrastructure/http/public-read-cache.ts";
import { BFF_RATE_LIMIT_POLICY } from "@/shared/infrastructure/rate-limit/bff-rate-limiter.ts";
import { enforceBffRateLimit } from "@/shared/infrastructure/rate-limit/enforce-bff-rate-limit.ts";

export interface PublicCompetitionExploreDeps {
  readonly cache?: EdgeCache;
  readonly createClient?: typeof createAnonymousProductApiClient;
  readonly enforceRateLimit?: typeof enforceBffRateLimit;
}

/**
 * Signed-out landing list of open, listed competitions (no actor). Each filter combination is
 * cached at the edge; only a miss is counted against the per-IP limit and reaches the API.
 */
export async function handlePublicCompetitionExploreRequest(
  request: Request,
  deps: PublicCompetitionExploreDeps = {},
): Promise<Response> {
  const parsed = openCompetitionsQuerySchema.safeParse(queryRecord(new URL(request.url)));
  if (!parsed.success) {
    return apiErrorResponse(400, {
      code: "api.validation_error",
      messageKey: "errors.api.validation_error",
      details: { issues: parsed.error.issues },
    });
  }
  const createClient = deps.createClient ?? createAnonymousProductApiClient;
  const enforceRateLimit = deps.enforceRateLimit ?? enforceBffRateLimit;

  return servePublicRead({
    request,
    cache: deps.cache,
    cacheKey: publicReadCacheKey(request, parsed.data),
    load: async () => {
      try {
        const { client, requestId } = await createClient(request);
        const rejection = await enforceRateLimit({
          request,
          actorId: null,
          requestId,
          policy: BFF_RATE_LIMIT_POLICY.publicCompetitionExplore,
        });
        if (rejection) return rejection;
        return jsonResponse(await client.competitions.listOpenAnonymously(parsed.data));
      } catch (error) {
        if (!(error instanceof Error)) {
          return productApiBffErrorResponse({ kind: "unexpected" });
        }
        return productApiBffErrorResponseForError(error);
      }
    },
  });
}
