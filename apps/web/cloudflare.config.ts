import { bindings, defineConfig, triggers } from "cf/config";

export default defineConfig({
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
      APP_BASE_URL: bindings.text("https://futrob.app"),
      NODE_ENV: bindings.text("production"),
      FUTROB_API_BASE_URL: bindings.text("https://api.futrob.app/api/v1"),
      FUTROB_AUTH_BASE_URL: bindings.text("https://auth.futrob.app"),
      MEDIA_BUCKET: bindings.r2({
        name: "futrob-media",
      }),
      JOB_QUEUE: bindings.queue({
        name: "futrob-job-queue",
      }),
    },
  },
});
