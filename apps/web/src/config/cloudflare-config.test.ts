import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { describe, expect, it } from "vite-plus/test";
import config from "../../cloudflare.config.ts";

describe("Worker bindings", () => {
  it.each(["development", "preview"])("loads .dev.vars in %s mode", (mode) => {
    const example = readFileSync(new URL("../../.dev.vars.example", import.meta.url), "utf8");
    const { domains, env } = config({ mode, isPreview: false }).worker;

    expect(domains).toBeUndefined();
    for (const name of Object.keys(parseEnv(example))) {
      expect(env).toHaveProperty([name, "type"], "secret");
    }
  });

  it("keeps production origins and requires service secrets at deployment", () => {
    const { domains, env } = config({ mode: "production", isPreview: false }).worker;

    expect(domains).toEqual(["futrob.com"]);
    expect(env).toMatchObject({
      APP_BASE_URL: { value: "https://futrob.com" },
      NODE_ENV: { value: "production" },
      SENTRY_ENVIRONMENT: { value: "production" },
      FUTROB_API_BASE_URL: { value: "https://api.futrob.com/v1" },
      FUTROB_AUTH_BASE_URL: { value: "https://auth.futrob.com" },
      INTERNAL_JOB_TIMEOUT_MS: { value: "30000" },
      AUTH_PROXY_SECRET: { type: "secret" },
      BFF_SERVICE_SECRET: { type: "secret" },
      INTERNAL_JOB_SECRET: { type: "secret" },
      CF_VERSION_METADATA: { type: "version-metadata" },
    });
    expect(env).not.toHaveProperty("ENVIRONMENT");
  });

  it("deploys staging as its own Worker against staging origins", () => {
    const { name, domains, observability, env } = config({
      mode: "staging",
      isPreview: false,
    }).worker;

    expect(name).toBe("futrob-web-staging");
    expect(domains).toEqual(["staging.futrob.com"]);
    expect(observability).toEqual({ enabled: true });
    expect(env).toMatchObject({
      APP_BASE_URL: { value: "https://staging.futrob.com" },
      NODE_ENV: { value: "production" },
      SENTRY_ENVIRONMENT: { value: "staging" },
      FUTROB_API_BASE_URL: { value: "https://api.staging.futrob.com/v1" },
      FUTROB_AUTH_BASE_URL: { value: "https://auth.staging.futrob.com" },
      INTERNAL_JOB_TIMEOUT_MS: { value: "30000" },
      AUTH_PROXY_SECRET: { type: "secret" },
      BFF_SERVICE_SECRET: { type: "secret" },
      INTERNAL_JOB_SECRET: { type: "secret" },
    });
  });

  it("shares no Worker, bucket, Queue or DLQ between production and staging", () => {
    const resources = (mode: string) => {
      const { name, env, triggers } = config({ mode, isPreview: false }).worker;
      const consumers = triggers.flatMap((trigger) =>
        trigger.type === "queue" ? [trigger.name, trigger.deadLetterQueue] : [],
      );
      // The Worker consumes the same queue it publishes to.
      expect(consumers).toContain(env.JOB_QUEUE.name);
      return [name, env.MEDIA_BUCKET.name, ...consumers];
    };

    expect(resources("production")).toEqual([
      "futrob-web",
      "futrob-media",
      "futrob-job-queue",
      "futrob-job-dlq",
    ]);
    expect(resources("staging")).toEqual([
      "futrob-web-staging",
      "futrob-media-staging",
      "futrob-job-queue-staging",
      "futrob-job-dlq-staging",
    ]);
  });

  it.each(["production", "staging", "development", "preview"])(
    "processes one Queue batch at a time in %s mode",
    (mode) => {
      const { triggers } = config({ mode, isPreview: false }).worker;
      expect(triggers.filter((trigger) => trigger.type === "queue")).toEqual([
        expect.objectContaining({ maxBatchSize: 10, maxConcurrency: 1, maxRetries: 3 }),
      ]);
    },
  );
});
