export {
  apiErrorDetailsSchema,
  apiErrorSchema,
  planLimitDetailSchema,
  type ApiErrorBody,
  type ApiErrorDetails,
} from "./errors.ts";
export {
  REQUEST_ID_HEADER,
  requestCorrelationSchema,
  requestIdSchema,
  type RequestCorrelation,
  type RequestId,
} from "./request-correlation.ts";
export { PUBLIC_READ_CACHE_CONTROL } from "./cache-control.ts";
export {
  ETAG_HEADER,
  IF_NONE_MATCH_HEADER,
  NOT_MODIFIED_HEADERS,
  notModifiedHeaders,
  type ReadableHeaders,
  PRIVATE_REVALIDATE_CACHE_CONTROL,
  forbidsStorage,
  ifNoneMatchSatisfied,
  weakEtag,
} from "./conditional-request.ts";
export {
  DEFAULT_CURSOR_PAGE_LIMIT,
  MAX_CURSOR_PAGE_LIMIT,
  cursorPaginationLimitSchema,
  cursorTokenSchema,
  optInCursorPaginationQuerySchema,
  type OptInCursorPaginationQuery,
} from "./pagination.ts";
export { healthResponseSchema, type HealthResponse } from "./meta/health.response.ts";
export {
  performanceDiagnosticsResponseSchema,
  type PerformanceDiagnosticsResponse,
} from "./meta/performance-diagnostics.response.ts";
export { pingResponseSchema, type PingResponse } from "./meta/ping.response.ts";
export * from "./game-data/index.ts";
export * from "./competitions/index.ts";
export * from "./identity/index.ts";
export * from "./organizations/index.ts";
export * from "./teams/index.ts";
export * from "./authorization/index.ts";
export * from "./encounters/index.ts";
export * from "./statistics/index.ts";
export * from "./analytics/index.ts";
export * from "./public-portal/index.ts";
export * from "./results/index.ts";
export * from "./notifications/index.ts";
export * from "./billing/index.ts";

export const apiV1 = {
  version: "v1" as const,
};

export { runConfirmationExpiryResponseSchema } from "./results-confirmation-expiry.ts";
export { runCandidateRecalculationResponseSchema } from "./results-candidate-recalculation.ts";
export {
  RATE_LIMIT_POLICY,
  checkRateLimitRequestSchema,
  checkRateLimitResponseSchema,
  rateLimitPolicySchema,
  type CheckRateLimitRequest,
  type CheckRateLimitResponse,
  type RateLimitPolicy,
} from "./rate-limits.ts";
