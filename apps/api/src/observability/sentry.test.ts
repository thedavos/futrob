import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const init = vi.fn();
const captureException = vi.fn();
const getClient = vi.fn();

vi.mock("@sentry/node", () => ({
  init,
  captureException,
  getClient,
}));

// Test files share modules here, so load a copy of sentry.ts that sees the mock.
vi.resetModules();
const { captureUnexpectedError, initSentry, isSentryEnabled } = await import("./sentry.ts");

// The next file in this worker must load sentry.ts with the real SDK.
afterAll(() => {
  vi.resetModules();
});

describe("API Sentry", () => {
  const originalDsn = process.env.SENTRY_DSN;
  const originalEnvironment = process.env.SENTRY_ENVIRONMENT;
  const originalRelease = process.env.SENTRY_RELEASE;
  const originalRailwaySha = process.env.RAILWAY_GIT_COMMIT_SHA;

  beforeEach(() => {
    init.mockReset();
    captureException.mockReset();
    getClient.mockReset();
    delete process.env.SENTRY_DSN;
    delete process.env.SENTRY_ENVIRONMENT;
    delete process.env.SENTRY_RELEASE;
    delete process.env.RAILWAY_GIT_COMMIT_SHA;
  });

  afterEach(() => {
    if (originalDsn === undefined) delete process.env.SENTRY_DSN;
    else process.env.SENTRY_DSN = originalDsn;
    if (originalEnvironment === undefined) delete process.env.SENTRY_ENVIRONMENT;
    else process.env.SENTRY_ENVIRONMENT = originalEnvironment;
    if (originalRelease === undefined) delete process.env.SENTRY_RELEASE;
    else process.env.SENTRY_RELEASE = originalRelease;
    if (originalRailwaySha === undefined) delete process.env.RAILWAY_GIT_COMMIT_SHA;
    else process.env.RAILWAY_GIT_COMMIT_SHA = originalRailwaySha;
  });

  it("does not initialize in development", () => {
    process.env.SENTRY_DSN = "https://public@o0.ingest.sentry.io/1";
    getClient.mockReturnValue(undefined);
    initSentry({ nodeEnv: "development" });
    expect(init).not.toHaveBeenCalled();
    expect(isSentryEnabled()).toBe(false);
  });

  it("initializes in production with service tags and no PII", () => {
    process.env.SENTRY_DSN = "https://public@o0.ingest.sentry.io/1";
    process.env.SENTRY_ENVIRONMENT = "staging";
    initSentry({ nodeEnv: "production" });
    const options = init.mock.calls[0]?.[0] as {
      dsn: string;
      environment: string;
      dataCollection: { userInfo: boolean; httpBodies: unknown[] };
      traceLifecycle: "static" | "stream";
      initialScope: { tags: Record<string, string> };
      beforeSend: (event: object, hint: object) => object | null;
    };
    expect(options).toMatchObject({
      dsn: "https://public@o0.ingest.sentry.io/1",
      environment: "staging",
      dataCollection: { userInfo: false, httpBodies: [] },
      traceLifecycle: "static",
      initialScope: { tags: { service: "api", environment: "staging" } },
    });
    const requestId = "9b020aa7-9c5e-4cca-b8ea-daeb047c6dca";
    const sent = options.beforeSend(
      {
        request: {
          data: { token: "session-token" },
          headers: { Authorization: "Bearer session-token", "X-Request-ID": requestId },
        },
      },
      {},
    );
    expect(sent).toMatchObject({ tags: { request_id: requestId } });
    expect(JSON.stringify(sent)).not.toMatch(/session-token/);
    expect(options.beforeSend({}, { originalException: { code: "api.not_found" } })).toBeNull();
    expect("release" in options).toBe(false);
  });

  it("forwards SENTRY_RELEASE or falls back to RAILWAY_GIT_COMMIT_SHA", () => {
    process.env.SENTRY_DSN = "https://public@o0.ingest.sentry.io/1";
    process.env.RAILWAY_GIT_COMMIT_SHA = "railway-sha-123";
    initSentry({ nodeEnv: "production" });
    expect(init.mock.calls[0]?.[0]).toMatchObject({ release: "railway-sha-123" });

    init.mockReset();
    process.env.SENTRY_RELEASE = "explicit-release-456";
    initSentry({ nodeEnv: "production" });
    expect(init.mock.calls[0]?.[0]).toMatchObject({ release: "explicit-release-456" });
  });

  it("does not capture expected failures", () => {
    getClient.mockReturnValue({});
    captureUnexpectedError({ code: "api.not_found" });
    expect(captureException).not.toHaveBeenCalled();
    const defect = new Error("panic");
    captureUnexpectedError(defect);
    expect(captureException).toHaveBeenCalledWith(defect);
  });
});
