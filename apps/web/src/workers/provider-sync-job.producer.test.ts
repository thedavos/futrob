import { describe, expect, it } from "vite-plus/test";
import { publishProviderSyncJobs } from "./provider-sync-job.producer.ts";
import { registerWorkers } from "@/bootstrap/register-workers.ts";

describe("publishProviderSyncJobs", () => {
  it("publishes only each persisted job's identity and correlation ID", async () => {
    const sent: unknown[] = [];
    await publishProviderSyncJobs({ send: async (message) => void sent.push(message) }, [
      { id: "job-1", requestId: "f4ca5e4d-ef53-4977-9d4e-f0a68566c6f7" },
      { id: "job-2", requestId: "f4ca5e4d-ef53-4977-9d4e-f0a68566c6f7" },
    ]);

    expect(sent).toEqual([
      { jobId: "job-1", requestId: "f4ca5e4d-ef53-4977-9d4e-f0a68566c6f7" },
      { jobId: "job-2", requestId: "f4ca5e4d-ef53-4977-9d4e-f0a68566c6f7" },
    ]);
  });

  it("carries a persisted job through the queue consumer to a terminal attempt", async () => {
    const queued: unknown[] = [];
    const job = {
      id: "job-2",
      organizationId: "org-1",
      providerKey: "ea-clubs" as const,
      status: "queued" as const,
      attempt: 0,
      maxAttempts: 4,
      requestId: "8e8994da-56e5-4d57-b518-c065a18842cc",
      availableAt: "2026-08-11T12:00:00.000Z",
      leaseExpiresAt: null,
      updatedAt: "2026-08-11T12:00:00.000Z",
    };
    await publishProviderSyncJobs({ send: async (message) => void queued.push(message) }, [job]);
    const actions: string[] = [];
    const fetcher: typeof fetch = async () =>
      Response.json({
        ...job,
        status: "succeeded",
        attempt: 1,
        availableAt: null,
      });
    const workers = registerWorkers({
      fetcher,
      apiBaseUrl: "https://api.futrob.test/api/v1",
      internalJobSecret: "secret",
      logger: { info: () => {}, warn: () => {}, error: () => {} },
      report: () => {},
    });

    await workers.queue({
      messages: queued.map((body) => ({
        body,
        ack: () => actions.push("ack"),
        retry: () => actions.push("retry"),
      })),
    });

    expect(actions).toEqual(["ack"]);
  });
});
