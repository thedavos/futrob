import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { describe, expect, it } from "vite-plus/test";
import config from "../../cloudflare.config.ts";

describe("Worker bindings", () => {
  it("lets the Vite plugin resolve every local setting from .dev.vars", () => {
    const example = readFileSync(new URL("../../.dev.vars.example", import.meta.url), "utf8");
    const { env } = config({ mode: "development", isPreview: false }).worker;

    for (const name of Object.keys(parseEnv(example))) {
      expect(env).toHaveProperty([name, "type"], "secret");
    }
  });

  it("keeps production origins and requires service secrets at deployment", () => {
    const { env } = config({ mode: "production", isPreview: false }).worker;

    expect(env).toMatchObject({
      APP_BASE_URL: { value: "https://futrob.app" },
      NODE_ENV: { value: "production" },
      FUTROB_API_BASE_URL: { value: "https://api.futrob.app/api/v1" },
      FUTROB_AUTH_BASE_URL: { value: "https://auth.futrob.app" },
      AUTH_PROXY_SECRET: { type: "secret" },
      BFF_SERVICE_SECRET: { type: "secret" },
      INTERNAL_JOB_SECRET: { type: "secret" },
      CF_VERSION_METADATA: { type: "version-metadata" },
    });
    expect(env).not.toHaveProperty("ENVIRONMENT");
  });
});
