import { registerAuditRoutes } from "@/http/routes/audit.ts";
import { registerStatisticsRebuildRoutes } from "@/http/routes/statistics-rebuild.ts";
import { registerScheduleChangeExpiryRoutes } from "@/http/routes/schedule-change-expiry.ts";
import { registerExternalClubCrestRoutes } from "@/http/routes/external-club-crests.ts";
import { compress } from "hono/compress";
import { cors } from "hono/cors";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { PRIVATE_REVALIDATE_CACHE_CONTROL, REQUEST_ID_HEADER } from "@futrob/api-contracts";
import type { DbHealthStatus } from "@/adapters/persistence/postgres.ts";
import { AuthInternalServiceError } from "@/context/auth-internal-error.ts";
import { authorizationRequestMemoMiddleware } from "@/context/authorization-request-memo.ts";
import { logCorrelatedError, type CorrelationLogger } from "@/context/request-correlation.ts";
import type { AppModules } from "@/di/create-modules.ts";
import { apiErrorResponse, openApiHttpExceptionResponse } from "@/http/errors.ts";
import { conditionalGet } from "@/http/middleware/conditional-get.ts";
import { createPerformanceMiddleware } from "@/http/middleware/performance.ts";
import { createRequestCorrelationMiddleware } from "@/http/middleware/request-correlation.ts";
import type { DirectRateLimitOptions } from "@/http/middleware/direct-rate-limit.ts";
import { ACTOR_ID_HEADER, type BearerSessionVerifier } from "@/http/middleware/service-auth.ts";
import { PerformanceRegistry } from "@/observability/performance/performance-registry.ts";
import { captureUnexpectedError } from "@/observability/sentry.ts";
import { createBackgroundTasks, type BackgroundTasks } from "@/utils/background-tasks.ts";
import {
  registerGameDataClubRoutes,
  registerPublicGameDataClubRoutes,
} from "@/http/routes/game-data-clubs.ts";
import {
  registerCompetitionRoutes,
  registerPublicCompetitionRoutes,
} from "@/http/routes/competitions.ts";
import { registerCompetitionParticipantRoutes } from "@/http/routes/competitions-participants.ts";
import {
  registerEntryInvitationRoutes,
  registerPublicEntryInvitationRoutes,
} from "@/http/routes/entry-invitations.ts";
import { registerMetaRoutes, registerPerformanceDiagnosticsRoutes } from "@/http/routes/meta.ts";
import { registerSanctionRoutes } from "@/http/routes/sanctions.ts";
import { registerActorPreferencesRoutes } from "@/http/routes/actor-preferences.ts";
import {
  registerAccountDeletionJobRoutes,
  registerAccountDeletionRoutes,
  registerPublicAccountDeletionRoutes,
} from "@/http/routes/account-deletion.ts";
import { registerOnboardingRoutes } from "@/http/routes/onboarding.ts";
import { registerOpenApiRoutes } from "@/http/routes/openapi.ts";
import { registerOrganizationRoutes } from "@/http/routes/organizations.ts";
import { registerBillingRoutes, registerPublicBillingRoutes } from "@/http/routes/billing.ts";
import { registerPublicPortalRoutes } from "@/http/routes/public-portal.ts";
import { registerRateLimitRoutes } from "@/http/routes/rate-limits.ts";
import { registerPlayerRoutes } from "@/http/routes/players.ts";
import { registerTeamRoutes } from "@/http/routes/teams.ts";
import { registerAuthorizationRoutes } from "@/http/routes/authorization.ts";
import { registerEncounterRoutes } from "@/http/routes/encounters.ts";
import { registerMatchCenterRoutes } from "@/http/routes/match-center.ts";
import { registerMeBootstrapRoutes } from "@/http/routes/me-bootstrap.ts";
import { registerOfficialSelectionRoutes } from "@/http/routes/official-selection.ts";
import { registerScheduleChangeRequestRoutes } from "@/http/routes/schedule-change-requests.ts";
import { registerFixtureRoutes } from "@/http/routes/fixtures.ts";
import { registerProviderSyncJobRoutes } from "@/http/routes/provider-sync-jobs.ts";
import { registerCandidateRecalculationRoutes } from "@/http/routes/candidate-recalculation.ts";
import { registerConfirmationExpiryRoutes } from "@/http/routes/confirmation-expiry.ts";
import { registerUpcomingMatchReminderRoutes } from "@/http/routes/upcoming-match-reminders.ts";
import { registerProviderHealthRoutes } from "@/http/routes/provider-health.ts";
import { registerActivityRoutes } from "@/http/routes/activities.ts";
import {
  registerEmailDispatchRoutes,
  registerEmailPreferenceRoutes,
  registerPublicEmailRoutes,
} from "@/http/routes/email.ts";

export interface AppDeps {
  readonly modules: AppModules;
  readonly checkDbHealth: () => Promise<DbHealthStatus>;
  /** Secret for cron/admin internal jobs (`/internal/.../run`, dispatch, sync). */
  readonly internalJobSecret: string;
  /** Secret for web BFF traffic (actor calls, anonymous BFF reads, rate limits). Defaults to `internalJobSecret`. */
  readonly bffServiceSecret?: string;
  /** Optional direct Bearer session verifier against `apps/auth` for native clients. */
  readonly verifyBearerSession?: BearerSessionVerifier;
  /** Optional direct-Bearer rate limiting (skips BFF-authenticated traffic to prevent double counting). */
  readonly directRateLimit?: DirectRateLimitOptions;
  readonly correlationLogger: CorrelationLogger;
  /** Origin of the web app, for absolute public media URLs (`WEB_BASE_URL`). */
  readonly webBaseUrl?: string;
  readonly resultGraphicsEnabled?: boolean;
  /** Counters shared with the instrumented pools; without it the app counts only its requests. */
  readonly performance?: PerformanceRegistry;
  /** Adds the diagnostic `Server-Timing` header. Off unless the environment opts in. */
  readonly serverTimingEnabled?: boolean;
  /** Tracks fire-and-forget work that must drain on graceful shutdown (and in tests). */
  readonly backgroundTasks?: BackgroundTasks;
}

const DEFAULT_CORS_ORIGINS = ["http://localhost:3000", "http://127.0.0.1:3000"] as const;

function resolveCorsOrigins(): string[] {
  const fromEnv = process.env.CORS_ORIGINS?.split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  return fromEnv && fromEnv.length > 0 ? fromEnv : [...DEFAULT_CORS_ORIGINS];
}

/** Statistics reads that answer `ETag` / `304` with a private, revalidated policy (#407). */
export const PRIVATE_STATISTICS_READ_PATHS = [
  "/organizations/:organizationId/competitions/:competitionId/standings",
  "/organizations/:organizationId/competitions/:competitionId/rankings",
  "/organizations/:organizationId/competitions/:competitionId/team-statistics",
  "/organizations/:organizationId/competitions/:competitionId/team-performance-ranking",
  "/players/me/statistics",
] as const;

/**
 * Builds the Hono app. All versioned routes and middlewares hang off the `v1` router,
 * mounted at canonical `/v1` and temporarily aliased at `/api/v1` for zero-downtime rollout.
 */
export function createApp(deps: AppDeps): Hono {
  const app = new Hono();
  const registry = deps.performance ?? new PerformanceRegistry({ now: () => new Date() });
  const backgroundTasks =
    deps.backgroundTasks ??
    createBackgroundTasks((cause) => {
      logCorrelatedError("background_task.failed", {
        errorName: cause instanceof Error ? cause.name : "UnknownError",
      });
      captureUnexpectedError(cause);
    });
  const allowedOrigins = new Set(resolveCorsOrigins());

  // gzip/deflate negotiated from Accept-Encoding, with `Vary: Accept-Encoding`. Bodies under
  // 1 KiB (by the Content-Length `jsonResponse` sets) stay uncompressed.
  app.use(compress());

  app.onError((error) => {
    if (error instanceof HTTPException) {
      const mapped = openApiHttpExceptionResponse(error);
      if (mapped) return mapped;
    }
    if (error instanceof AuthInternalServiceError) {
      logCorrelatedError("http.request.auth_internal_failed", { code: error.code });
      return apiErrorResponse(503, {
        code: error.code,
        messageKey: `errors.${error.code}`,
      });
    }
    logCorrelatedError("http.request.failed", { errorName: error.name });
    captureUnexpectedError(error);
    return apiErrorResponse(500, {
      code: "api.unexpected_error",
      messageKey: "errors.api.unexpected_error",
    });
  });

  const v1 = new Hono();
  v1.use(
    "*",
    cors({
      origin: (origin) => (origin && allowedOrigins.has(origin) ? origin : null),
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: [
        "Accept",
        "Authorization",
        "Content-Type",
        "If-None-Match",
        "X-Futrob-Actor-Id",
        REQUEST_ID_HEADER,
      ],
      exposeHeaders: [REQUEST_ID_HEADER, "ETag"],
    }),
  );
  // Outside correlation, whose request log carries the measurements.
  v1.use(
    "*",
    createPerformanceMiddleware({ registry, serverTiming: deps.serverTimingEnabled ?? false }),
  );
  v1.use("*", createRequestCorrelationMiddleware(deps.correlationLogger));
  v1.use("*", authorizationRequestMemoMiddleware());
  // ETag / 304 after the publication gate or the authorization decision (#407, ADR-0036).
  v1.use("/public/*", conditionalGet());
  for (const path of PRIVATE_STATISTICS_READ_PATHS) {
    v1.use(
      path,
      conditionalGet({
        cacheControl: PRIVATE_REVALIDATE_CACHE_CONTROL,
        vary: ["Authorization", ACTOR_ID_HEADER],
      }),
    );
  }

  registerMetaRoutes(v1, deps);
  registerPerformanceDiagnosticsRoutes(v1, deps, registry);
  registerPublicPortalRoutes(v1, deps);
  registerPublicBillingRoutes(v1, deps);
  registerPublicEmailRoutes(v1, deps);
  registerOpenApiRoutes(v1);
  registerProviderSyncJobRoutes(v1, deps);
  registerConfirmationExpiryRoutes(v1, deps);
  registerEmailDispatchRoutes(v1, deps);
  registerUpcomingMatchReminderRoutes(v1, deps);
  registerAccountDeletionJobRoutes(v1, deps);
  registerScheduleChangeExpiryRoutes(v1, deps);
  registerExternalClubCrestRoutes(v1, deps);
  registerCandidateRecalculationRoutes(v1, deps);
  registerRateLimitRoutes(v1, deps);
  registerPublicAccountDeletionRoutes(v1, deps, backgroundTasks);
  registerPublicEntryInvitationRoutes(v1, deps);
  registerPublicGameDataClubRoutes(v1, deps);
  registerPublicCompetitionRoutes(v1, deps);
  registerProviderHealthRoutes(v1, deps);
  registerStatisticsRebuildRoutes(v1, deps);
  registerGameDataClubRoutes(v1, deps);
  registerCompetitionRoutes(v1, deps);
  registerCompetitionParticipantRoutes(v1, deps);
  registerEntryInvitationRoutes(v1, deps);
  registerSanctionRoutes(v1, deps);
  registerAuditRoutes(v1, deps);
  registerOnboardingRoutes(v1, deps);
  registerActorPreferencesRoutes(v1, deps);
  registerEmailPreferenceRoutes(v1, deps);
  registerAccountDeletionRoutes(v1, deps);
  registerMeBootstrapRoutes(v1, deps);
  registerOrganizationRoutes(v1, deps);
  registerBillingRoutes(v1, deps);
  registerPlayerRoutes(v1, deps);
  registerTeamRoutes(v1, deps);
  registerAuthorizationRoutes(v1, deps);
  registerEncounterRoutes(v1, deps);
  registerMatchCenterRoutes(v1, deps);
  registerScheduleChangeRequestRoutes(v1, deps);
  registerOfficialSelectionRoutes(v1, deps);
  registerFixtureRoutes(v1, deps);
  registerActivityRoutes(v1, deps);

  app.route("/v1", v1);
  // Temporary backwards-compatibility alias for zero-downtime rollout between Railway and
  // Cloudflare Workers; remove once all deployed Workers, healthchecks, and webhooks use `/v1`.
  app.route("/api/v1", v1);

  return app;
}
