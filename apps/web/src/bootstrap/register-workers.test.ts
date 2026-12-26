import { describe, expect, it } from "vite-plus/test";
import { hangingFetcher } from "@/workers/internal-job.test-helper.ts";
import {
  InvalidQueueMessageError,
  MAX_BATCH_CONCURRENCY,
  registerWorkers,
} from "./register-workers.ts";
import type { WorkerErrorExtras, WorkerErrorReporter } from "@/observability/sentry.ts";

const REQUEST_ID = "b0e3c6fa-fe1e-4866-8573-84ba9e52e437";

function observability() {
  const logs: Array<{ level: "info" | "warn" | "error"; event: string; fields?: object }> = [];
  const reports: Array<{
    cause: unknown;
    tags: Readonly<Record<string, string>>;
    extras?: WorkerErrorExtras;
  }> = [];
  const report: WorkerErrorReporter = (cause, tags, extras) => {
    reports.push({ cause, tags, extras });
  };
  return {
    logs,
    reports,
    report,
    logger: {
      info: (event: string, fields?: object) => logs.push({ level: "info", event, fields }),
      warn: (event: string, fields?: object) => logs.push({ level: "warn", event, fields }),
      error: (event: string, fields?: object) => logs.push({ level: "error", event, fields }),
    },
  };
}

describe("registerWorkers", () => {
  it("acknowledges completed jobs and retries transient runner failures", async () => {
    const responses = [
      Response.json(jobResponse("succeeded", null)),
      Response.json(jobResponse("retry_scheduled", "2026-08-11T12:00:07.000Z")),
      new Response(null, { status: 503 }),
      Response.json(jobResponse("dead", null)),
    ];
    const fetcher: typeof fetch = async () =>
      responses.shift() ?? new Response(null, { status: 500 });
    const { logs, reports, report, logger } = observability();
    const workers = registerWorkers({
      fetcher,
      apiBaseUrl: "https://api.futrob.test/v1",
      internalJobSecret: "secret",
      now: () => new Date("2026-08-11T12:00:00.000Z"),
      logger,
      report,
    });
    const actions: string[] = [];
    const message = (jobId: string) => ({
      body: { jobId, requestId: REQUEST_ID },
      ack: () => actions.push(`ack:${jobId}`),
      retry: (options?: { delaySeconds?: number }) =>
        actions.push(`retry:${jobId}:${options?.delaySeconds ?? 0}`),
    });

    await workers.queue({
      messages: [message("job-1"), message("job-2"), message("job-3"), message("job-4")],
    });

    expect(actions).toEqual(
      expect.arrayContaining(["ack:job-1", "retry:job-2:7", "retry:job-3:0", "ack:job-4"]),
    );
    // Every settled delivery logs the durable status, so a redrive that only reached `dead`
    // is distinguishable from one that succeeded.
    const settled = (jobId: string, action: string, status: string) => ({
      level: "info",
      event: "queue.message.settled",
      fields: { job: "game_data_sync", jobId, requestId: REQUEST_ID, action, status },
    });
    expect(logs.filter((entry) => entry.level === "info")).toEqual(
      expect.arrayContaining([
        settled("job-1", "ack", "succeeded"),
        settled("job-2", "retry", "retry_scheduled"),
        settled("job-4", "ack", "dead"),
      ]),
    );
    expect(logs.filter((entry) => entry.level === "info")).toHaveLength(3);
    // Only the failure is logged as an error and reported; the API-ordered retry is not a defect.
    expect(logs.filter((entry) => entry.level !== "info")).toEqual([
      {
        level: "error",
        event: "queue.message.failed",
        fields: {
          job: "game_data_sync",
          jobId: "job-3",
          requestId: REQUEST_ID,
          error: "Error: Provider sync runner returned 503",
        },
      },
    ]);
    expect(reports).toEqual([
      {
        cause: expect.objectContaining({ message: "Provider sync runner returned 503" }),
        tags: {
          handler: "queue",
          job: "game_data_sync",
          job_id: "job-3",
          request_id: REQUEST_ID,
        },
        extras: undefined,
      },
    ]);
  });

  it.each([
    { batchConcurrency: undefined, peakInFlight: MAX_BATCH_CONCURRENCY },
    { batchConcurrency: 3, peakInFlight: 3 },
  ])(
    "keeps at most $peakInFlight of 6 messages in flight and settles each one",
    async ({ batchConcurrency, peakInFlight }) => {
      const { report, logger } = observability();
      const replies = new Map<string, () => Response>([
        ["job-1", () => Response.json(jobResponse("succeeded", null))],
        ["job-2", () => new Response(null, { status: 503 })],
        ["job-3", () => Response.json(jobResponse("retry_scheduled", "2026-08-11T12:00:07.000Z"))],
        ["job-4", () => Response.json(jobResponse("succeeded", null))],
        ["job-5", () => Response.json(jobResponse("dead", null))],
        ["job-6", () => Response.json(jobResponse("succeeded", null))],
      ]);
      const inFlight: Array<() => void> = [];
      let arrived: () => void = () => undefined;
      const started: string[] = [];
      const fetcher: typeof fetch = (input) => {
        const jobId = new URL(String(input)).pathname.split("/").at(-2) ?? "";
        started.push(jobId);
        return new Promise((resolve) => {
          inFlight.push(() => resolve(replies.get(jobId)?.() ?? new Response(null)));
          arrived();
        });
      };
      const actions: string[] = [];
      const queued = registerWorkers({
        fetcher,
        apiBaseUrl: "https://api.futrob.test/v1",
        internalJobSecret: "secret",
        now: () => new Date("2026-08-11T12:00:00.000Z"),
        batchConcurrency,
        logger,
        report,
      }).queue({
        messages: [...replies.keys()].map((jobId) => ({
          body: { jobId, requestId: REQUEST_ID },
          ack: () => actions.push(`ack:${jobId}`),
          retry: (options) => actions.push(`retry:${jobId}:${options?.delaySeconds ?? "default"}`),
        })),
      });

      let peak = 0;
      for (let settled = 0; settled < replies.size; settled += 1) {
        // Wait until every free lane has taken its next message, then answer the oldest one.
        const expected = Math.min(peakInFlight, replies.size - settled);
        while (inFlight.length < expected) {
          await new Promise<void>((resolve) => {
            arrived = resolve;
          });
        }
        peak = Math.max(peak, inFlight.length);
        inFlight.shift()?.();
      }
      await queued;

      expect(peak).toBe(peakInFlight);
      expect(started).toEqual([...replies.keys()]);
      expect(actions.slice().sort()).toEqual([
        "ack:job-1",
        "ack:job-4",
        "ack:job-5",
        "ack:job-6",
        "retry:job-2:default",
        "retry:job-3:7",
      ]);
    },
  );

  it("logs and reports a hung runner before retrying once the request times out", async () => {
    const { logs, reports, report, logger } = observability();
    const actions: string[] = [];
    await registerWorkers({
      fetcher: hangingFetcher,
      apiBaseUrl: "https://api.futrob.test/v1",
      internalJobSecret: "secret",
      timeoutMs: 1,
      logger,
      report,
    }).queue({
      messages: [
        {
          body: { jobId: "job-9", requestId: REQUEST_ID },
          ack: () => actions.push("ack"),
          retry: (options) => {
            // Retrying happens after the failure is already visible.
            expect(reports).toHaveLength(1);
            actions.push(`retry:${options?.delaySeconds ?? "default"}`);
          },
        },
      ],
    });

    expect(actions).toEqual(["retry:default"]);
    expect(reports[0]?.cause).toMatchObject({ name: "TimeoutError" });
    expect(reports[0]?.tags).toMatchObject({ job: "game_data_sync", job_id: "job-9" });
    expect(logs.map((entry) => entry.event)).toEqual(["queue.message.failed"]);
  });

  it("acknowledges an invalid payload after reporting why, without its body", async () => {
    const { logs, reports, report, logger } = observability();
    const actions: string[] = [];
    let called = false;
    const secretLooking = "Bearer leaked-token@example.com";
    await registerWorkers({
      fetcher: async () => {
        called = true;
        return new Response(null, { status: 500 });
      },
      apiBaseUrl: "https://api.futrob.test/v1",
      internalJobSecret: "secret",
      logger,
      report,
    }).queue({
      messages: [
        {
          body: { jobId: 42, requestId: secretLooking, extra: secretLooking },
          ack: () => {
            expect(reports).toHaveLength(1);
            actions.push("ack");
          },
          retry: () => actions.push("retry"),
        },
      ],
    });

    expect(called).toBe(false);
    expect(actions).toEqual(["ack"]);
    expect(reports).toEqual([
      {
        cause: expect.any(InvalidQueueMessageError),
        tags: { handler: "queue", job: "game_data_sync" },
        extras: { issues: ["jobId:invalid_type"] },
      },
    ]);
    expect(logs).toEqual([
      {
        level: "warn",
        event: "queue.message.invalid",
        fields: { job: "game_data_sync", issues: "jobId:invalid_type" },
      },
    ]);
    expect(JSON.stringify({ logs, reports })).not.toContain("leaked-token");
  });
});

function jobResponse(status: "succeeded" | "retry_scheduled" | "dead", availableAt: string | null) {
  if (status === "retry_scheduled") {
    return {
      id: "job-1",
      organizationId: "org-1",
      providerKey: "ea-clubs",
      status,
      attempt: 1,
      maxAttempts: 4,
      requestId: "b0e3c6fa-fe1e-4866-8573-84ba9e52e437",
      availableAt,
      leaseExpiresAt: null,
      updatedAt: "2026-08-11T12:00:00.000Z",
      lastErrorCode: "game_data.ea_clubs_timeout",
    };
  }
  return {
    id: "job-1",
    organizationId: "org-1",
    providerKey: "ea-clubs",
    status,
    attempt: 1,
    maxAttempts: 4,
    requestId: "b0e3c6fa-fe1e-4866-8573-84ba9e52e437",
    availableAt,
    leaseExpiresAt: null,
    updatedAt: "2026-08-11T12:00:00.000Z",
  };
}
