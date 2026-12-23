import { describe, expect, it } from "vite-plus/test";
import {
  DEFAULT_INTERNAL_JOB_TIMEOUT_MS,
  internalJobTimeoutMs,
  postInternalJob,
} from "./internal-job.ts";
import { hangingFetcher } from "./internal-job.test-helper.ts";

describe("postInternalJob", () => {
  it("POSTs with service auth, extra headers and an abort signal", async () => {
    let sent: { url: string; init: RequestInit | undefined } | undefined;
    await postInternalJob(
      {
        apiBaseUrl: "https://api.futrob.test/api/v1/",
        internalJobSecret: "job-secret",
        fetcher: async (url, init) => {
          sent = { url: String(url), init };
          return new Response(null, { status: 204 });
        },
      },
      "/internal/example/run",
      { "X-Request-ID": "req-1" },
    );
    expect(sent).toEqual({
      url: "https://api.futrob.test/api/v1/internal/example/run",
      init: {
        method: "POST",
        headers: { Authorization: "Bearer job-secret", "X-Request-ID": "req-1" },
        signal: expect.any(AbortSignal),
      },
    });
  });

  it("calls the fetcher unbound, as workerd's global fetch requires", async () => {
    let receiver: unknown = "not called";
    await postInternalJob(
      {
        apiBaseUrl: "https://api.futrob.test/api/v1",
        internalJobSecret: "job-secret",
        fetcher: async function (this: unknown) {
          receiver = this;
          return new Response(null, { status: 204 });
        },
      },
      "/internal/example/run",
    );
    expect(receiver).toBeUndefined();
  });

  it("aborts a request the API never answers with a TimeoutError", async () => {
    await expect(
      postInternalJob(
        {
          apiBaseUrl: "https://api.futrob.test/api/v1",
          internalJobSecret: "job-secret",
          fetcher: hangingFetcher,
          timeoutMs: 1,
        },
        "/internal/example/run",
      ),
    ).rejects.toMatchObject({ name: "TimeoutError" });
  });

  it.each([
    [undefined, DEFAULT_INTERNAL_JOB_TIMEOUT_MS],
    ["", DEFAULT_INTERNAL_JOB_TIMEOUT_MS],
    ["abc", DEFAULT_INTERNAL_JOB_TIMEOUT_MS],
    ["-5", DEFAULT_INTERNAL_JOB_TIMEOUT_MS],
    ["1.5", DEFAULT_INTERNAL_JOB_TIMEOUT_MS],
    ["12000", 12_000],
  ])("reads INTERNAL_JOB_TIMEOUT_MS=%j as %i ms", (raw, expected) => {
    expect(internalJobTimeoutMs(raw)).toBe(expected);
  });
});
