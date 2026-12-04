import { FutrobApiError } from "@futrob/sdk";
import { describe, expect, it } from "vite-plus/test";
import { handleRequestEncounterProviderSync } from "./encounter-provider-sync.ts";

const requestId = "032141c9-0574-4129-86d4-7192bdbbcadd";
const syncing = { state: "syncing", lastCompletedAt: null, nextRetryAt: null, lastErrorCode: null };

function setup(answer: () => Promise<unknown>, queueAvailable = true) {
  const sent: unknown[] = [];
  let requested = 0;
  const send = (encounterId: string) =>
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
          queueAvailable ? { send: async (message) => void sent.push(message) } : undefined,
      },
    );
  return { send, sent, requested: () => requested };
}

describe("an Encounter's EA sync through the web Worker", () => {
  it("publishes the jobs the API created and answers with the sync state", async () => {
    const { send, sent } = setup(async () => ({
      sync: syncing,
      jobs: [{ id: "job-1", requestId }],
    }));

    const response = await send("encounter-1");

    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ sync: syncing, jobs: [{ id: "job-1", requestId }] });
    expect(sent).toEqual([{ jobId: "job-1", requestId }]);
  });

  it("asks the API for nothing while no queue could run the jobs", async () => {
    const { send, requested } = setup(async () => ({ sync: syncing, jobs: [] }), false);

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
