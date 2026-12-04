import { FutrobApiError } from "@futrob/sdk";
import { describe, expect, it } from "vite-plus/test";
import { handleRequestEncounterProviderSync } from "./encounter-provider-sync.ts";

const requestId = "032141c9-0574-4129-86d4-7192bdbbcadd";
const syncing = { state: "syncing", lastCompletedAt: null, nextRetryAt: null, lastErrorCode: null };

function setup(
  answer: () => Promise<unknown>,
  queueAvailable = true,
  send: (message: unknown) => Promise<void> = async () => {},
) {
  const sent: unknown[] = [];
  const reported: unknown[] = [];
  let requested = 0;
  const request = (encounterId: string) =>
    handleRequestEncounterProviderSync(
      new Request(`https://app.futrob.test/api/v1/encounters/${encounterId}/provider-sync`, {
        method: "POST",
      }),
      { encounterId },
      {
        connect: async () => ({
          requestId,
          client: {
            encounters: {
              requestProviderSync: async () => {
                requested += 1;
                return answer() as never;
              },
              getProviderSync: async () => syncing as never,
            },
          },
        }),
        getQueue: async () =>
          queueAvailable
            ? {
                send: async (message) => {
                  sent.push(message);
                  await send(message);
                },
              }
            : undefined,
        report: (cause) => void reported.push(cause),
      },
    );
  return { send: request, sent, reported, requested: () => requested };
}

describe("an Encounter's EA sync through the web Worker", () => {
  it("publishes the jobs the API created and answers with the sync state", async () => {
    const { send, sent } = setup(async () => ({
      sync: syncing,
      jobs: [{ id: "job-1", requestId }],
      quotaExhausted: null,
    }));

    const response = await send("encounter-1");

    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({
      sync: syncing,
      jobs: [{ id: "job-1", requestId }],
      quotaExhausted: null,
    });
    expect(sent).toEqual([{ jobId: "job-1", requestId }]);
  });

  it("still publishes the other jobs and answers with the sync when one send fails", async () => {
    const jobs = ["job-1", "job-2", "job-3"].map((id) => ({ id, requestId }));
    const outage = new Error("queue unavailable");
    const { send, sent, reported } = setup(
      async () => ({ sync: syncing, jobs, quotaExhausted: null }),
      true,
      async (message) => {
        if ((message as { jobId: string }).jobId === "job-2") throw outage;
      },
    );

    const response = await send("encounter-1");

    // The jobs are persisted; the recovery cron runs the one the queue missed.
    expect(response.status).toBe(202);
    expect(await response.json()).toMatchObject({ sync: syncing });
    expect(sent.map((message) => (message as { jobId: string }).jobId)).toEqual([
      "job-1",
      "job-2",
      "job-3",
    ]);
    expect(reported).toEqual([outage]);
  });

  it("asks the API for nothing while no queue could run the jobs", async () => {
    const { send, requested } = setup(
      async () => ({ sync: syncing, jobs: [], quotaExhausted: null }),
      false,
    );

    const response = await send("encounter-1");

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "game_data.sync_queue_unavailable" });
    expect(requested()).toBe(0);
  });

  it("passes the API's refusal through and publishes nothing", async () => {
    const { send, sent } = setup(async () => {
      throw new FutrobApiError({
        status: 403,
        body: {
          code: "game_data.encounter_sync_forbidden",
          messageKey: "errors.game_data.encounter_sync_forbidden",
        },
      });
    });

    const response = await send("encounter-1");

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "game_data.encounter_sync_forbidden" });
    expect(sent).toEqual([]);
  });
});
