import {
  getMyPlayerInsightsQuerySchema,
  getMyTeammateComparisonParamsSchema,
  type GetMyPlayerInsightsQuery,
} from "@futrob/api-contracts";
import type { FutrobClient } from "@futrob/sdk";
import {
  createAuthenticatedProductApiClient,
  productApiBffErrorResponse,
  productApiBffErrorResponseForError,
} from "@/context/create-authenticated-product-api-client.ts";
import {
  apiErrorResponse,
  jsonResponse,
  queryRecord,
  type JsonSerializable,
} from "@/shared/infrastructure/http/api-response.ts";
import { runRateLimitedBffRequest } from "@/shared/infrastructure/rate-limit/bff-rate-limit-guard.ts";
import { BFF_RATE_LIMIT_POLICY } from "@/shared/infrastructure/rate-limit/bff-rate-limiter.ts";
import { enforceBffRateLimit } from "@/shared/infrastructure/rate-limit/enforce-bff-rate-limit.ts";

type StatisticsClient = Pick<
  FutrobClient["statistics"],
  "getMyPlayerInsights" | "getMyTeammateComparison" | "getMyPlayerCard"
>;
type AuthenticatedClient = Pick<
  Awaited<ReturnType<typeof createAuthenticatedProductApiClient>>,
  "actorId" | "requestId"
> & { readonly client: { readonly statistics: StatisticsClient } };

export type PlayerInsightsBffDeps = {
  readonly authenticate: (request: Request) => Promise<AuthenticatedClient>;
  readonly enforce: Parameters<typeof runRateLimitedBffRequest>[0]["enforce"];
};

const defaultDeps: PlayerInsightsBffDeps = {
  authenticate: (request) => createAuthenticatedProductApiClient(request),
  enforce: enforceBffRateLimit,
};

type Issues = readonly { readonly message: string }[];

function invalid(issues: Issues) {
  return apiErrorResponse(400, {
    code: "api.validation_error",
    messageKey: "errors.api.validation_error",
    details: { issues },
  });
}

/** Player Plus analysis has its own rate limit, so it cannot use up the free profile's. */
async function handleInsightsRead(
  request: Request,
  deps: PlayerInsightsBffDeps,
  read: (
    statistics: StatisticsClient,
    query: GetMyPlayerInsightsQuery,
  ) => Promise<JsonSerializable>,
): Promise<Response> {
  try {
    const query = getMyPlayerInsightsQuerySchema.safeParse(queryRecord(new URL(request.url)));
    if (!query.success) return invalid(query.error.issues);
    return await runRateLimitedBffRequest({
      request,
      policy: BFF_RATE_LIMIT_POLICY.playerInsights,
      authenticate: () => deps.authenticate(request),
      enforce: deps.enforce,
      next: async ({ client }) => jsonResponse(await read(client.statistics, query.data)),
    });
  } catch (error) {
    if (!(error instanceof Error)) return productApiBffErrorResponse({ kind: "unexpected" });
    return productApiBffErrorResponseForError(error);
  }
}

export function handleGetMyPlayerInsights(request: Request, deps = defaultDeps) {
  return handleInsightsRead(request, deps, (statistics, query) =>
    statistics.getMyPlayerInsights(query),
  );
}

export function handleGetMyPlayerCard(request: Request, deps = defaultDeps) {
  return handleInsightsRead(request, deps, (statistics, query) =>
    statistics.getMyPlayerCard(query),
  );
}

export async function handleGetMyTeammateComparison(
  request: Request,
  params: { readonly teammateId: string },
  deps = defaultDeps,
) {
  const path = getMyTeammateComparisonParamsSchema.safeParse(params);
  if (!path.success) return invalid(path.error.issues);
  return handleInsightsRead(request, deps, (statistics, query) =>
    statistics.getMyTeammateComparison({ ...query, ...path.data }),
  );
}
