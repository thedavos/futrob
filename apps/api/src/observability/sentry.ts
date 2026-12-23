import * as Sentry from "@sentry/node";
import {
  applySentryEventPolicy,
  applySentryTransactionPolicy,
  isExpectedFailure,
  scrubSentryEnvelope,
  sentrySdkOptions,
  withRequestIdTag,
} from "@futrob/logger";
import { currentRequestCorrelation } from "@/context/request-correlation.ts";

/**
 * Sentry is production-only: it initializes exclusively when the process runs
 * with NODE_ENV=production AND a SENTRY_DSN is configured. In development,
 * nothing leaves the machine — styled console logs are the observability
 * surface.
 *
 * Expected failures are TaggedErrors mapped by `failureToHttp`; they never
 * reach `app.onError`, so everything that does arrive here is a defect
 * (Panic-style) and worth capturing.
 */

export function initSentry(env: { nodeEnv?: string }): void {
  const options = sentrySdkOptions({
    dsn: process.env.SENTRY_DSN,
    nodeEnv: env.nodeEnv ?? process.env.NODE_ENV,
    environment: process.env.SENTRY_ENVIRONMENT,
    service: "api",
    tracesSampleRate: process.env.SENTRY_TRACES_SAMPLE_RATE,
    release: process.env.SENTRY_RELEASE?.trim() || process.env.RAILWAY_GIT_COMMIT_SHA,
  });
  if (!options) return;

  const nodeOptions: Sentry.NodeOptions = {
    dsn: options.dsn,
    environment: options.environment,
    tracesSampleRate: options.tracesSampleRate,
    dataCollection: options.dataCollection,
    traceLifecycle: options.traceLifecycle,
    initialScope: { tags: { ...options.initialScope.tags } },
    integrations: (defaults) => [
      ...defaults,
      {
        name: "FutrobEnvelopeScrubber",
        setup(client) {
          client.on("beforeEnvelope", scrubSentryEnvelope);
        },
      },
    ],
    beforeSend(event, hint) {
      const scrubbed = applySentryEventPolicy(event, hint);
      if (!scrubbed) return null;
      return withRequestIdTag(scrubbed, currentRequestCorrelation()?.requestId);
    },
    beforeSendTransaction(event) {
      return applySentryTransactionPolicy(event);
    },
  };
  if (options.release) nodeOptions.release = options.release;
  Sentry.init(nodeOptions);
}

export function isSentryEnabled(): boolean {
  return Sentry.getClient() !== undefined;
}

/** Captures unexpected defects at execution boundaries; ignores expected failures. */
export function captureUnexpectedError(cause: unknown): void {
  if (!Sentry.getClient()) return;
  if (isExpectedFailure(cause)) return;
  Sentry.captureException(cause);
}

export function registerGlobalSentryHandlers(): void {
  if (!Sentry.getClient()) return;
  process.on("unhandledRejection", (cause) => {
    captureUnexpectedError(cause);
  });
  process.on("uncaughtException", (cause) => {
    captureUnexpectedError(cause);
  });
}

/** Flushes buffered Sentry events during graceful shutdown. */
export async function flushSentry(timeoutMs: number): Promise<boolean> {
  if (!Sentry.getClient()) return true;
  return Sentry.flush(timeoutMs);
}
