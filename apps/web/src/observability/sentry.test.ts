import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const captureException = vi.fn();
const getClient = vi.fn();
const setExtras = vi.fn();
const setTags = vi.fn();
const withSentry = vi.fn((configFn: (env: object) => unknown, handler: unknown) => {
  lastOptions = configFn;
  return handler;
});
let lastOptions: ((env: object) => unknown) | undefined;

vi.mock("@sentry/cloudflare", () => ({
  withSentry,
  captureException,
  getClient,
  withScope: (callback: (scope: object) => void) => callback({ setTags, setExtras }),
}));

const { captureWorkerError, withWorkerSentry } = await import("./sentry.ts");

describe("web Sentry worker wrapper", () => {
  beforeEach(() => {
    captureException.mockReset();
    getClient.mockReset();
    setExtras.mockReset();
    setTags.mockReset();
    lastOptions = undefined;
  });

  it("does not send when the SDK is not initialized", () => {
    getClient.mockReturnValue(undefined);
    captureWorkerError(new Error("boom"));
    expect(captureException).not.toHaveBeenCalled();
  });

  it("does not send options in development even with a DSN", () => {
    const worker = { fetch: () => new Response("ok") };
    expect(withWorkerSentry(worker)).toBe(worker);
    expect(
      lastOptions?.({
        SENTRY_DSN: "https://public@o0.ingest.sentry.io/1",
        NODE_ENV: "development",
      }),
    ).toEqual({ enabled: false });
  });

  it("enables in production with the web service tag and scrubs credentials", () => {
    withWorkerSentry({ fetch: () => new Response("ok") });
    const options = lastOptions?.({
      SENTRY_DSN: "https://public@o0.ingest.sentry.io/1",
      NODE_ENV: "production",
      SENTRY_ENVIRONMENT: "production",
    }) as {
      initialScope: { tags: Record<string, string> };
      dataCollection: { userInfo: boolean; httpBodies: unknown[] };
      traceLifecycle: "static" | "stream";
      beforeSend: (event: object, hint: object) => object | null;
      beforeSendTransaction: (event: object) => object | null;
      integrations: (defaults: Array<{ name: string }>) => Array<{ name: string }>;
    };
    // Every failed delivery is reported: identical errors of different jobs are not deduplicated.
    expect(
      options.integrations([{ name: "Dedupe" }, { name: "RequestData" }]).map((i) => i.name),
    ).toEqual(["RequestData", "FutrobEnvelopeScrubber"]);
    expect(options.initialScope.tags).toEqual({ service: "web", environment: "production" });
    const inviteUrl = "https://app.futrob.com/roster-invitations/accept/SYNTHETIC_INVITE_TOKEN";
    expect(
      JSON.stringify(
        options.beforeSendTransaction({
          transaction: "GET /roster-invitations/accept/SYNTHETIC_INVITE_TOKEN",
          contexts: { trace: { data: { "url.full": inviteUrl } } },
          spans: [{ data: { "url.full": inviteUrl } }],
        }),
      ),
    ).not.toMatch(/SYNTHETIC_INVITE_TOKEN/);
    expect(options.dataCollection.userInfo).toBe(false);
    expect(options.dataCollection.httpBodies).toEqual([]);
    expect(options.traceLifecycle).toBe("static");
    const requestId = "9b020aa7-9c5e-4cca-b8ea-daeb047c6dca";
    const sent = options.beforeSend(
      {
        request: {
          data: { password: "secret-pass" },
          headers: { Authorization: "Bearer session-token", "X-Request-ID": requestId },
        },
        user: { email: "ana@club.mx" },
      },
      {},
    );
    expect(sent).toMatchObject({
      request: { headers: { Authorization: "[Filtered]", "X-Request-ID": requestId } },
      tags: { request_id: requestId },
    });
    expect(sent).not.toHaveProperty("request.data");
    expect(JSON.stringify(sent)).not.toMatch(/secret-pass|session-token|ana@club\.mx/);
    expect("release" in options).toBe(false);
  });

  it("forwards CF_VERSION_METADATA.id as Sentry release when present", () => {
    withWorkerSentry({ fetch: () => new Response("ok") });
    const options = lastOptions?.({
      SENTRY_DSN: "https://public@o0.ingest.sentry.io/1",
      NODE_ENV: "production",
      SENTRY_ENVIRONMENT: "production",
      CF_VERSION_METADATA: { id: "cf-ver-2026-12-23" },
    }) as { release?: string };
    expect(options.release).toBe("cf-ver-2026-12-23");
  });

  it("prefers SENTRY_RELEASE over CF_VERSION_METADATA.id when both are set", () => {
    withWorkerSentry({ fetch: () => new Response("ok") });
    const withExplicit = lastOptions?.({
      SENTRY_DSN: "https://public@o0.ingest.sentry.io/1",
      NODE_ENV: "production",
      SENTRY_ENVIRONMENT: "production",
      SENTRY_RELEASE: "explicit-web-release",
      CF_VERSION_METADATA: { id: "cf-ver-2026-12-23" },
    }) as { release?: string };
    expect(withExplicit.release).toBe("explicit-web-release");

    const withBlank = lastOptions?.({
      SENTRY_DSN: "https://public@o0.ingest.sentry.io/1",
      NODE_ENV: "production",
      SENTRY_ENVIRONMENT: "production",
      SENTRY_RELEASE: "   ",
      CF_VERSION_METADATA: { id: "cf-ver-2026-12-23" },
    }) as { release?: string };
    expect(withBlank.release).toBe("cf-ver-2026-12-23");
  });

  it("drops expected failures and sends defects", () => {
    getClient.mockReturnValue({});
    captureWorkerError({ code: "api.not_found" });
    expect(captureException).not.toHaveBeenCalled();
    const defect = new Error("queue failed");
    captureWorkerError(defect, { handler: "queue" });
    expect(captureException).toHaveBeenCalledWith(defect);
    expect(setTags).toHaveBeenCalledWith({ handler: "queue" });
    expect(setExtras).not.toHaveBeenCalled();
  });

  it("tags each event on its own scope and keeps diagnostics as extras", () => {
    getClient.mockReturnValue({});
    const defect = new Error("cron failed");
    captureWorkerError(
      defect,
      { handler: "scheduled", job: "account_deletion", cron: "7 * * * *" },
      { issues: ["jobId"] },
    );
    expect(setTags).toHaveBeenCalledWith({
      handler: "scheduled",
      job: "account_deletion",
      cron: "7 * * * *",
    });
    expect(setExtras).toHaveBeenCalledWith({ issues: ["jobId"] });
    expect(captureException).toHaveBeenCalledWith(defect);
  });
});
