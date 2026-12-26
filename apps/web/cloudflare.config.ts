import { bindings, defineConfig, triggers } from "cf/config";

/**
 * Resources of each deployed environment. `npm run deploy:staging -w @futrob/web` builds with
 * `--mode staging` and deploys `futrob-web-staging`, its own Worker with its own R2 bucket, Queue
 * and DLQ, against the staging product API and auth. Every other mode names production's.
 */
const ENVIRONMENTS = {
  production: {
    worker: "futrob-web",
    domain: "futrob.com",
    appBaseUrl: "https://futrob.com",
    apiBaseUrl: "https://api.futrob.com/v1",
    authBaseUrl: "https://auth.futrob.com",
    sentryEnvironment: "production",
    mediaBucket: "futrob-media",
    jobQueue: "futrob-job-queue",
    jobDeadLetterQueue: "futrob-job-dlq",
  },
  staging: {
    worker: "futrob-web-staging",
    domain: "staging.futrob.com",
    appBaseUrl: "https://staging.futrob.com",
    apiBaseUrl: "https://api.staging.futrob.com/v1",
    authBaseUrl: "https://auth.staging.futrob.com",
    sentryEnvironment: "staging",
    mediaBucket: "futrob-media-staging",
    jobQueue: "futrob-job-queue-staging",
    jobDeadLetterQueue: "futrob-job-dlq-staging",
  },
} as const;

export default defineConfig(({ mode }) => {
  const target = mode === "staging" ? ENVIRONMENTS.staging : ENVIRONMENTS.production;
  const baseWorker = {
    name: target.worker,
    compatibilityDate: "2026-07-17",
    compatibilityFlags: ["nodejs_compat", "enable_request_signal"],
    entrypoint: "src/server.ts",
    // Workers Logs: keeps `queue.message.*` and `scheduled.job.*` console events searchable in
    // the dashboard. Sentry still receives the defects (src/observability/sentry.ts).
    observability: { enabled: true },
    triggers: [
      // Each schedule must have a job list in src/bootstrap/scheduled-jobs.ts, which dispatches
      // by `controller.cron`: every minute for the operational runners, every 15 minutes for
      // account deletion. Workers Free allows 5 Cron triggers per account, and production and
      // staging share it: stagger new jobs there by minute instead of adding a trigger.
      triggers.scheduled({ schedule: "* * * * *" }),
      triggers.scheduled({ schedule: "7,22,37,52 * * * *" }),
      triggers.queue({
        // Nothing consumes the DLQ: messages wait there for inspection and manual redrive
        // (docs/operations/job-queue-dlq.md); .github/workflows/job-dlq-backlog.yml alerts.
        deadLetterQueue: target.jobDeadLetterQueue,
        maxBatchSize: 10,
        // One batch at a time; register-workers.ts bounds the messages in flight within it.
        maxConcurrency: 1,
        maxRetries: 3,
        name: target.jobQueue,
      }),
    ],
    env: {
      // Vite 2 resolves only secret bindings from .dev.vars, including local URL overrides.
      ...(mode === "development" || mode === "preview"
        ? {
            APP_BASE_URL: bindings.secret(),
            ENVIRONMENT: bindings.secret(),
            NODE_ENV: bindings.secret(),
            FUTROB_API_BASE_URL: bindings.secret(),
            FUTROB_AUTH_BASE_URL: bindings.secret(),
          }
        : {
            APP_BASE_URL: bindings.text(target.appBaseUrl),
            NODE_ENV: bindings.text("production"),
            SENTRY_ENVIRONMENT: bindings.text(target.sentryEnvironment),
            FUTROB_API_BASE_URL: bindings.text(target.apiBaseUrl),
            FUTROB_AUTH_BASE_URL: bindings.text(target.authBaseUrl),
            // Cap for each Cron/Queue POST to the product API (src/workers/internal-job.ts).
            INTERNAL_JOB_TIMEOUT_MS: bindings.text("30000"),
          }),
      // Declared secrets are required: `cf deploy` fails while the Worker lacks one. SENTRY_DSN
      // is optional, so it stays undeclared; deploys keep the value set on the Worker.
      AUTH_PROXY_SECRET: bindings.secret(),
      BFF_SERVICE_SECRET: bindings.secret(),
      INTERNAL_JOB_SECRET: bindings.secret(),
      CF_VERSION_METADATA: bindings.versionMetadata(),
      MEDIA_BUCKET: bindings.r2({ name: target.mediaBucket }),
      JOB_QUEUE: bindings.queue({ name: target.jobQueue }),
    },
  };
  const worker: typeof baseWorker & { domains?: string[] } = baseWorker;
  if (mode !== "development" && mode !== "preview") {
    worker.domains = [target.domain];
  }
  return { worker };
});
