import * as Sentry from "@sentry/cloudflare";
import {
  applySentryEventPolicy,
  applySentryTransactionPolicy,
  isExpectedFailure,
  scrubSentryEnvelope,
  sentrySdkOptions,
} from "@futrob/logger";

/**
 * Sentry is production-only for the web Worker: `withWorkerSentry` initializes
 * exclusively when SENTRY_DSN is configured AND NODE_ENV=production (Worker
 * vars). In development, nothing leaves the machine — console logs are the
 * observability surface.
 *
 * The wrapper instruments fetch/queue/scheduled handlers; expected TaggedError
 * failures are mapped to HTTP responses inside handlers, so anything reaching
 * Sentry here is a defect.
 */

function cloudflareSentryOptions<
  Env extends {
    readonly NODE_ENV?: string;
    readonly SENTRY_DSN?: string;
    readonly SENTRY_ENVIRONMENT?: string;
    readonly SENTRY_RELEASE?: string;
    readonly CF_VERSION_METADATA?: { readonly id?: string };
  },
>(env: Env): Sentry.CloudflareOptions {
  const options = sentrySdkOptions({
    dsn: env.SENTRY_DSN,
    nodeEnv: env.NODE_ENV,
    environment: env.SENTRY_ENVIRONMENT ?? process.env.SENTRY_ENVIRONMENT,
    service: "web",
    release: env.SENTRY_RELEASE?.trim() || env.CF_VERSION_METADATA?.id,
  });
  // `withSentry` still merges `env.SENTRY_DSN` when this callback returns
  // undefined, so development must return `enabled: false` explicitly.
  if (!options) return { enabled: false };
  const cloudflareOptions: Sentry.CloudflareOptions = {
    dsn: options.dsn,
    environment: options.environment,
    tracesSampleRate: options.tracesSampleRate,
    dataCollection: options.dataCollection,
    traceLifecycle: options.traceLifecycle,
    initialScope: { tags: { ...options.initialScope.tags } },
    // Dedupe compares only message and stack, so a second job failing the same way (a persistent
    // 500 across Queue deliveries or Cron jobs) would be dropped despite its own `job_id` tag.
    integrations: (defaults) => [
      ...defaults.filter((integration) => integration.name !== "Dedupe"),
      {
        name: "FutrobEnvelopeScrubber",
        setup(client) {
          client.on("beforeEnvelope", scrubSentryEnvelope);
        },
      },
    ],
    beforeSend(event, hint) {
      return applySentryEventPolicy(event, hint);
    },
    beforeSendTransaction(event) {
      return applySentryTransactionPolicy(event);
    },
  };
  if (options.release) cloudflareOptions.release = options.release;
  return cloudflareOptions;
}

export function withWorkerSentry<
  Env extends {
    readonly NODE_ENV?: string;
    readonly SENTRY_DSN?: string;
    readonly SENTRY_ENVIRONMENT?: string;
    readonly SENTRY_RELEASE?: string;
    readonly CF_VERSION_METADATA?: { readonly id?: string };
  },
  T,
>(handler: T): T {
  // SAFETY: TanStack Start's fetch is (Request, RequestOptions?), not Cloudflare's
  // (Request, Env, ExecutionContext). withSentry still wraps the handler object.
  return Sentry.withSentry(
    (env: Env) => cloudflareSentryOptions(env),
    handler as Parameters<typeof Sentry.withSentry>[1],
  ) as T;
}

/** Diagnostics that are not worth a searchable tag, such as validation issue paths. */
export type WorkerErrorExtras = Readonly<Record<string, string | readonly string[]>>;

/** Reports a Worker failure with searchable per-event tags; {@link captureWorkerError} in production. */
export type WorkerErrorReporter = (
  cause: unknown,
  tags: Readonly<Record<string, string>>,
  extras?: WorkerErrorExtras,
) => void;

/**
 * No-op unless the SDK was initialized (dev stays console-only). `tags` (`handler`, `job`,
 * `cron`, `job_id`, …) are searchable and, like `extras`, live on a scope created for this
 * event only: concurrent jobs in one invocation never inherit each other's `job` tag.
 */
export function captureWorkerError(
  cause: unknown,
  tags?: Readonly<Record<string, string>>,
  extras?: WorkerErrorExtras,
): void {
  if (!Sentry.getClient()) return;
  if (isExpectedFailure(cause)) return;
  Sentry.withScope((scope) => {
    if (tags) scope.setTags(tags);
    if (extras) scope.setExtras(extras);
    Sentry.captureException(cause);
  });
}
