import "@/http/openapi/zod-openapi-setup.ts";
import { startProviderCachePurge } from "@/di/game-data-persistence.composition.ts";
import { serve } from "@hono/node-server";
import {
  createPostgresHealth,
  createPostgresPool,
  createRateLimitPostgresPool,
} from "@/adapters/persistence/postgres.ts";
import { createApp } from "@/app.ts";
import { createAuthIntegrationFromEnv } from "@/di/auth-internal.composition.ts";
import { emailSettingsFrom } from "@/di/email-settings.composition.ts";
import { loadEnv } from "@/config/env.ts";
import {
  consoleCorrelationLogger,
  currentRequestCorrelation,
} from "@/context/request-correlation.ts";
import {
  apiConsoleLogger,
  shouldUseJsonLogs,
  styledConsoleCorrelationLogger,
} from "@/context/styled-console-logger.ts";
import {
  paymentSettings,
  revenueCatFromEnv,
  runBillingMaintenance,
} from "@/di/payment-settings.ts";
import { createModules } from "@/di/create-modules.ts";
import {
  rawArchiveConfigFromEnv,
  startRawObservationArchive,
} from "@/di/raw-observation-archive.composition.ts";
import { httpServerTimeouts } from "@/http-timeouts.ts";
import {
  rateLimitSettingsFromEnv,
  startRateLimitWindowPurge,
} from "@/di/rate-limits.composition.ts";
import { instrumentPool } from "@/observability/performance/instrument-pool.ts";
import { PerformanceRegistry } from "@/observability/performance/performance-registry.ts";
import { flushSentry, initSentry, registerGlobalSentryHandlers } from "@/observability/sentry.ts";
import { createBackgroundTasks } from "@/utils/background-tasks.ts";
import { loadDotEnvFile } from "@/utils/load-dotenv.ts";
import { asActorId } from "@futrob/shared-kernel";
import { z } from "zod";

const postgresErrorCodeSchema = z.object({ code: z.string() });
const FOREIGN_KEY_VIOLATION = "23503";

loadDotEnvFile();

const env = loadEnv();
initSentry(env);
registerGlobalSentryHandlers();
const pool = createPostgresPool(
  env.databaseUrl,
  (error) =>
    apiConsoleLogger.error("postgres.pool.connection_error", {
      pool: "product",
      errorName: error.name,
    }),
  { max: env.dbPoolMax, statementTimeoutMillis: env.dbStatementTimeoutMs },
);
const rateLimitPool = createRateLimitPostgresPool({
  databaseUrl: env.databaseUrl,
  onConnectionError: (error) =>
    apiConsoleLogger.error("postgres.pool.connection_error", {
      pool: "rate_limit",
      errorName: error.name,
    }),
});
const performanceRegistry = new PerformanceRegistry({ now: () => new Date() });
for (const [name, instrumented] of [
  ["product", pool],
  ["rate_limit", rateLimitPool],
] as const) {
  if (!instrumented) continue;
  instrumentPool(instrumented, {
    name,
    registry: performanceRegistry,
    onSlowQuery: (query) =>
      apiConsoleLogger.warn("db.query.slow", {
        ...query,
        requestId: currentRequestCorrelation()?.requestId ?? null,
      }),
  });
}
const dbHealth = createPostgresHealth(pool);

const email = emailSettingsFrom(env, fetch);
if (email.sender === null || email.sender === "memory") {
  apiConsoleLogger.warn("email.provider.not_configured", {
    mode: email.sender === "memory" ? "memory" : "pending",
  });
}
if (env.nodeEnv === "production" && !env.hasDedicatedBffSecret) {
  apiConsoleLogger.warn("api.security.shared_service_secret", {
    detail:
      "BFF_SERVICE_SECRET is unset or equals INTERNAL_JOB_SECRET; configure distinct secrets for BFF traffic and internal jobs.",
  });
}
const { authInternal, verifyBearerSession } = createAuthIntegrationFromEnv(env, fetch);
const rateLimit = rateLimitSettingsFromEnv(env.rateLimitFingerprintSecret, process.env, (error) =>
  apiConsoleLogger.error(error.code, { variable: error.variable, reason: error.message }),
);

const mobileStore = revenueCatFromEnv(process.env, fetch);
if (mobileStore && !pool) throw new Error("Mobile subscriptions require Postgres");
const payments = paymentSettings(process.env, env.webBaseUrl, fetch);
if (payments && !pool) throw new Error("Payments require Postgres");
const modules = createModules({
  mobileStore,
  payments,
  fetcher: fetch,
  eaClubsBaseUrl: env.eaClubsBaseUrl,
  pool,
  resultsSystemActorId: env.resultsSystemActorId,
  schedulingSystemActorId: env.schedulingSystemActorId,
  email,
  rateLimitPool,
  rateLimit,
  cachePlanCatalog: true,
  authInternal,
});

let syncing = false;
const paymentTimer = modules.billing.payments
  ? setInterval(async () => {
      if (syncing) return;
      syncing = true;
      const failed = () => apiConsoleLogger.error("billing.reconciliation.failed", {});
      try {
        await modules.billing.payments?.reconcile(failed);
        if (pool) await runBillingMaintenance(pool, email.sender);
      } catch {
        failed();
      } finally {
        syncing = false;
      }
    }, 15000).unref()
  : undefined;
const providerCachePurge = startProviderCachePurge({
  pool,
  clock: { now: () => new Date() },
  onError: (error) =>
    apiConsoleLogger.error("provider_cache.purge.failed", { errorName: error.name }),
});

const rawArchiveConfig = rawArchiveConfigFromEnv(process.env);
if (env.nodeEnv === "production" && rawArchiveConfig.status === "disabled") {
  apiConsoleLogger.warn("raw_archive.not_configured", {
    detail: "Raw provider payloads stay in Postgres until the archive is configured.",
    variables: rawArchiveConfig.variables.join(","),
  });
}
const rawObservationArchive = startRawObservationArchive({
  pool,
  config: rawArchiveConfig,
  clock: { now: () => new Date() },
  fetcher: fetch,
  onArchived: (result) => apiConsoleLogger.info("raw_archive.run.completed", result),
  onError: (error) =>
    apiConsoleLogger.error("raw_archive.run.failed", {
      errorName: error.name,
      reason: error.message,
    }),
});

const rateLimitPurgeSchedule = startRateLimitWindowPurge({
  pool: rateLimitPool,
  clock: { now: () => new Date() },
  settings: rateLimit,
  onError: (error) => apiConsoleLogger.error("rate_limit.purge.failed", { errorName: error.name }),
});
if (env.initialSuperuserActorId) {
  try {
    await modules.authorization.bootstrapInitialSuperuser(asActorId(env.initialSuperuserActorId));
  } catch (error) {
    // Actors are provisioned by apps/auth on first sign-in (ADR-0021), so the
    // configured id may not exist yet. Start anyway; the bootstrap retries on the next boot.
    const postgresError = postgresErrorCodeSchema.safeParse(error);
    if (!postgresError.success || postgresError.data.code !== FOREIGN_KEY_VIOLATION) throw error;
    apiConsoleLogger.warn("authorization.initial_superuser.actor_missing", {
      actorId: env.initialSuperuserActorId,
    });
  }
}

const backgroundTasks = createBackgroundTasks((cause) => {
  apiConsoleLogger.error("background_task.failed", {
    errorName: cause instanceof Error ? cause.name : "UnknownError",
  });
});

const app = createApp({
  modules,
  checkDbHealth: () => dbHealth.check(),
  internalJobSecret: env.internalJobSecret,
  bffServiceSecret: env.bffServiceSecret,
  webBaseUrl: env.webBaseUrl,
  performance: performanceRegistry,
  serverTimingEnabled: env.serverTimingEnabled,
  resultGraphicsEnabled: process.env.RESULT_GRAPHICS_ENABLED === "true",
  verifyBearerSession,
  backgroundTasks,
  directRateLimit: {
    rateLimits: modules.rateLimits,
    trustedIpHeader: env.trustedIpHeader,
    bypassInDevelopment: env.explicitDevelopmentMode,
  },
  correlationLogger: shouldUseJsonLogs()
    ? consoleCorrelationLogger
    : styledConsoleCorrelationLogger,
});

const server = serve(
  { fetch: app.fetch, port: env.port, serverOptions: httpServerTimeouts(process.env) },
  (info) => {
    apiConsoleLogger.info("server.listening", {
      url: `http://localhost:${info.port}/v1`,
    });
  },
);

const SHUTDOWN_CLOSE_TIMEOUT_MS = 10_000;
const SHUTDOWN_PURGE_TIMEOUT_MS = 2_000;
const SHUTDOWN_FLUSH_MS = 2_000;
let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(paymentTimer);
  // Timers stop here; a run in progress ends at its next batch while HTTP drains.
  const purges = Promise.allSettled([providerCachePurge?.stop(), rawObservationArchive?.stop()]);
  apiConsoleLogger.info("server.stopping", { signal });
  await Promise.race([
    new Promise<void>((resolve) => server.close(() => resolve())),
    new Promise<void>((resolve) => setTimeout(resolve, SHUTDOWN_CLOSE_TIMEOUT_MS).unref()),
  ]);
  await Promise.race([
    backgroundTasks.drain(),
    new Promise<void>((resolve) => setTimeout(resolve, SHUTDOWN_CLOSE_TIMEOUT_MS).unref()),
  ]);
  await Promise.race([
    purges,
    new Promise<void>((resolve) => setTimeout(resolve, SHUTDOWN_PURGE_TIMEOUT_MS).unref()),
  ]);
  await rateLimitPurgeSchedule?.stop().catch(() => undefined);
  await dbHealth.close().catch(() => undefined);
  await rateLimitPool?.end().catch(() => undefined);
  await flushSentry(SHUTDOWN_FLUSH_MS);
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
