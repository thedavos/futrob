import { bindings, defineConfig, triggers } from "cf/config";

export default defineConfig(({ mode }) => ({
  worker: {
    name: "futrob-web",
    compatibilityDate: "2026-07-17",
    compatibilityFlags: ["nodejs_compat", "enable_request_signal"],
    entrypoint: "src/server.ts",
    triggers: [
      triggers.scheduled({
        schedule: "* * * * *",
      }),
      triggers.queue({
        deadLetterQueue: "futrob-job-dlq",
        maxBatchSize: 10,
        maxRetries: 3,
        name: "futrob-job-queue",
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
            APP_BASE_URL: bindings.text("https://futrob.app"),
            NODE_ENV: bindings.text("production"),
            FUTROB_API_BASE_URL: bindings.text("https://api.futrob.app/api/v1"),
            FUTROB_AUTH_BASE_URL: bindings.text("https://auth.futrob.app"),
          }),
      AUTH_PROXY_SECRET: bindings.secret(),
      BFF_SERVICE_SECRET: bindings.secret(),
      INTERNAL_JOB_SECRET: bindings.secret(),
      CF_VERSION_METADATA: bindings.versionMetadata(),
      MEDIA_BUCKET: bindings.r2({
        name: "futrob-media",
      }),
      JOB_QUEUE: bindings.queue({
        name: "futrob-job-queue",
      }),
    },
  },
}));
