import { describe, expect, it } from "vite-plus/test";
import { parseAppEnv } from "@/config/env.ts";

describe("parseAppEnv", () => {
  it("reads configured web BFF environment variables", () => {
    const env = parseAppEnv({
      APP_BASE_URL: "https://futrob.app",
      BFF_SERVICE_SECRET: "bff-secret",
      INTERNAL_JOB_SECRET: "job-secret",
    });

    expect(env).toEqual({
      APP_BASE_URL: "https://futrob.app",
      BFF_SERVICE_SECRET: "bff-secret",
      INTERNAL_JOB_SECRET: "job-secret",
    });
  });

  it("falls back to INTERNAL_JOB_SECRET when BFF_SERVICE_SECRET is omitted", () => {
    const env = parseAppEnv({ INTERNAL_JOB_SECRET: "legacy-secret" });
    expect(env.BFF_SERVICE_SECRET).toBe("legacy-secret");
    expect(env.INTERNAL_JOB_SECRET).toBe("legacy-secret");
  });

  it("applies local defaults when optional variables are omitted", () => {
    const env = parseAppEnv({});
    expect(env).toEqual({
      APP_BASE_URL: "http://localhost:3000",
      BFF_SERVICE_SECRET: "",
      INTERNAL_JOB_SECRET: "",
    });
  });
});
