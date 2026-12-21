import { describe, expect, it } from "vite-plus/test";
import { loadEnv } from "./env.ts";

describe("loadEnv", () => {
  it("applies defaults for port, DB pool max, and keeps missing NODE_ENV fail-closed", () => {
    const env = loadEnv({ INTERNAL_JOB_SECRET: "shared-secret" });
    expect(env.port).toBe(8787);
    expect(env.dbPoolMax).toBe(15);
    expect(env.explicitDevelopmentMode).toBe(false);
    expect(loadEnv({ NODE_ENV: "development" }).explicitDevelopmentMode).toBe(true);
    expect(loadEnv({ NODE_ENV: "production" }).explicitDevelopmentMode).toBe(false);
    expect(env.bffServiceSecret).toBe("shared-secret");
    expect(env.hasDedicatedBffSecret).toBe(false);
    expect(env.trustedIpHeader).toBeUndefined();
  });

  it("parses dedicated BFF secret, DB_POOL_MAX bounds, and trusted IP header", () => {
    const env = loadEnv({
      INTERNAL_JOB_SECRET: "job-secret",
      BFF_SERVICE_SECRET: "bff-secret",
      DB_POOL_MAX: "25",
      API_TRUSTED_IP_HEADER: " X-Real-IP ",
      FUTROB_AUTH_BASE_URL: "http://auth.internal:8788",
      AUTH_INTERNAL_SECRET: "internal-auth-secret",
    });
    expect(env.bffServiceSecret).toBe("bff-secret");
    expect(env.hasDedicatedBffSecret).toBe(true);
    expect(env.dbPoolMax).toBe(25);
    expect(env.trustedIpHeader).toBe("x-real-ip");
    expect(env.futrobAuthBaseUrl).toBe("http://auth.internal:8788");
    expect(env.authInternalSecret).toBe("internal-auth-secret");

    expect(loadEnv({ DB_POOL_MAX: "0" }).dbPoolMax).toBe(15);
    expect(loadEnv({ DB_POOL_MAX: "500" }).dbPoolMax).toBe(15);
  });

  it("bounds the statement timeout and keeps Server-Timing off unless asked for", () => {
    expect(loadEnv({}).dbStatementTimeoutMs).toBe(10_000);
    expect(loadEnv({ DB_STATEMENT_TIMEOUT_MS: "5000" }).dbStatementTimeoutMs).toBe(5_000);
    for (const invalid of ["0", "999", "60001", "5s", "1500.5"]) {
      expect(loadEnv({ DB_STATEMENT_TIMEOUT_MS: invalid }).dbStatementTimeoutMs).toBe(10_000);
    }

    expect(loadEnv({}).serverTimingEnabled).toBe(false);
    expect(loadEnv({ NODE_ENV: "production" }).serverTimingEnabled).toBe(false);
    expect(loadEnv({ NODE_ENV: "development" }).serverTimingEnabled).toBe(true);
    expect(
      loadEnv({ NODE_ENV: "production", SERVER_TIMING_ENABLED: "true" }).serverTimingEnabled,
    ).toBe(true);
  });
});
