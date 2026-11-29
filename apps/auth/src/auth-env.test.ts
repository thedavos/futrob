import { describe, expect, it } from "vite-plus/test";
import {
  buildAuthEnv,
  buildAuthServerConfig,
  collectProductionAuthWarnings,
  parseTrustedOrigins,
} from "./auth-env.ts";

describe("buildAuthEnv", () => {
  const validEnv = {
    APP_BASE_URL: "https://futrob.app",
    BETTER_AUTH_SECRET: "a-secure-test-secret-with-32-characters",
    BETTER_AUTH_TRUSTED_ORIGINS: "https://futrob.app",
  } as const;

  it("uses APP_BASE_URL as the default Better Auth origin", () => {
    const env = buildAuthEnv(validEnv);

    expect(env.BETTER_AUTH_URL).toBe("https://futrob.app");
    expect(env.BETTER_AUTH_TRUSTED_ORIGINS).toEqual(["https://futrob.app"]);
  });

  it("normalizes configured origins", () => {
    const env = buildAuthEnv({
      ...validEnv,
      APP_BASE_URL: "https://futrob.app/",
      BETTER_AUTH_URL: "https://auth.futrob.app/",
    });
    expect(env.BETTER_AUTH_URL).toBe("https://auth.futrob.app");
  });

  it("honors an explicit trusted-origins list", () => {
    const env = buildAuthEnv({
      ...validEnv,
      BETTER_AUTH_TRUSTED_ORIGINS: "https://futrob.app, https://preview.futrob.app",
    });
    expect(env.BETTER_AUTH_TRUSTED_ORIGINS).toEqual([
      "https://futrob.app",
      "https://preview.futrob.app",
    ]);
  });

  it("splits and trims origin lists", () => {
    expect(parseTrustedOrigins(" https://a.test , ,https://b.test ")).toEqual([
      "https://a.test",
      "https://b.test",
    ]);
  });

  it("rejects missing or short secrets", () => {
    expect(() => buildAuthEnv({ ...validEnv, BETTER_AUTH_SECRET: "too-short" })).toThrow(
      "BETTER_AUTH_SECRET",
    );
  });

  it("rejects missing trusted origins instead of trusting the request host", () => {
    expect(() => buildAuthEnv({ ...validEnv, BETTER_AUTH_TRUSTED_ORIGINS: undefined })).toThrow(
      "BETTER_AUTH_TRUSTED_ORIGINS",
    );
  });

  it("rejects origins with paths, credentials, or non-HTTP protocols", () => {
    expect(() => buildAuthEnv({ ...validEnv, APP_BASE_URL: "https://futrob.app/auth" })).toThrow(
      "APP_BASE_URL",
    );
    expect(() =>
      buildAuthEnv({
        ...validEnv,
        BETTER_AUTH_TRUSTED_ORIGINS: "https://user:secret@futrob.app",
      }),
    ).toThrow("BETTER_AUTH_TRUSTED_ORIGINS");
    expect(() => buildAuthEnv({ ...validEnv, BETTER_AUTH_URL: "javascript:alert(1)" })).toThrow(
      "BETTER_AUTH_URL",
    );
  });

  it("requires a Resend key and sender when account email goes through Resend", () => {
    expect(buildAuthEnv(validEnv).AUTH_EMAIL).toEqual({ delivery: "disabled" });
    expect(() => buildAuthEnv({ ...validEnv, AUTH_EMAIL_DELIVERY: "resend" })).toThrow(
      "RESEND_API_KEY",
    );
    expect(
      buildAuthEnv({
        ...validEnv,
        AUTH_EMAIL_DELIVERY: "resend",
        RESEND_API_KEY: "re_synthetic",
        EMAIL_FROM: "Futrob <cuenta@futrob.app>",
      }).AUTH_EMAIL,
    ).toEqual({ delivery: "resend", apiKey: "re_synthetic", from: "Futrob <cuenta@futrob.app>" });
    expect(() => buildAuthEnv({ ...validEnv, AUTH_EMAIL_DELIVERY: "smtp" })).toThrow(
      "AUTH_EMAIL_DELIVERY",
    );
  });

  describe("buildAuthServerConfig", () => {
    const serverEnv = { ...validEnv, DATABASE_URL: "postgres://user:pass@localhost/futrob" };

    it("requires DATABASE_URL and defaults port and pool size", () => {
      expect(() => buildAuthServerConfig(validEnv)).toThrow("DATABASE_URL");
      const config = buildAuthServerConfig(serverEnv);
      expect(config.port).toBe(8788);
      expect(config.poolMax).toBe(10);
      expect(config.clientIp).toEqual({ proxySecret: undefined, trustedHeader: undefined });
      expect(config.internalSecret).toBeUndefined();
    });

    it("validates port, pool size, proxy/internal secrets and trusted IP header", () => {
      expect(buildAuthServerConfig({ ...serverEnv, PORT: "3001" }).port).toBe(3001);
      expect(() => buildAuthServerConfig({ ...serverEnv, PORT: "http" })).toThrow("PORT");
      expect(buildAuthServerConfig({ ...serverEnv, AUTH_DB_POOL_MAX: "20" }).poolMax).toBe(20);
      expect(() => buildAuthServerConfig({ ...serverEnv, AUTH_DB_POOL_MAX: "0" })).toThrow(
        "AUTH_DB_POOL_MAX",
      );
      expect(() => buildAuthServerConfig({ ...serverEnv, AUTH_DB_POOL_MAX: "51" })).toThrow(
        "AUTH_DB_POOL_MAX",
      );
      expect(() => buildAuthServerConfig({ ...serverEnv, AUTH_PROXY_SECRET: "short" })).toThrow(
        "AUTH_PROXY_SECRET",
      );
      expect(() => buildAuthServerConfig({ ...serverEnv, AUTH_INTERNAL_SECRET: "short" })).toThrow(
        "AUTH_INTERNAL_SECRET",
      );
      expect(
        buildAuthServerConfig({ ...serverEnv, AUTH_TRUSTED_IP_HEADER: " X-Real-IP " }).clientIp
          .trustedHeader,
      ).toBe("x-real-ip");
      expect(() =>
        buildAuthServerConfig({ ...serverEnv, AUTH_TRUSTED_IP_HEADER: "x-futrob-client-ip" }),
      ).toThrow("AUTH_TRUSTED_IP_HEADER");
    });

    it("surfaces production readiness warnings only when NODE_ENV=production", () => {
      const bare = buildAuthServerConfig(serverEnv);
      expect(collectProductionAuthWarnings(bare, "development")).toEqual([]);
      expect(collectProductionAuthWarnings(bare, undefined)).toEqual([]);
      expect(collectProductionAuthWarnings(bare, "production").map((w) => w.code)).toEqual([
        "auth.config.trusted_ip_header_unset",
        "auth.config.email_delivery_not_resend",
        "auth.config.internal_secret_unset",
      ]);

      const ready = buildAuthServerConfig({
        ...serverEnv,
        AUTH_TRUSTED_IP_HEADER: "x-real-ip",
        AUTH_INTERNAL_SECRET: "an-internal-secret-with-at-least-32-chars",
        AUTH_EMAIL_DELIVERY: "resend",
        RESEND_API_KEY: "re_synthetic",
        EMAIL_FROM: "Futrob <cuenta@futrob.app>",
      });
      expect(collectProductionAuthWarnings(ready, "production")).toEqual([]);
    });
  });
});
