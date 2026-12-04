import {
  encounterProviderSyncSchema,
  requestEncounterProviderSyncResponseSchema,
  type RequestId,
} from "@futrob/api-contracts";
import type { FutrobClient } from "@futrob/sdk";
import {
  productApiBffErrorResponse,
  productApiBffErrorResponseForError,
} from "@/context/product-api-bff-error-response.ts";
import { apiErrorResponse, jsonResponse } from "@/shared/infrastructure/http/api-response.ts";
import {
  publishProviderSyncJobs,
  type ProviderSyncJobQueue,
} from "@/workers/provider-sync-job.producer.ts";

type EncounterSyncClient = {
  readonly encounters: Pick<FutrobClient["encounters"], "requestProviderSync" | "getProviderSync">;
};

/** Resolves the session actor and a product API client that speaks for it. */
export type ConnectEncounterSyncApi = (
  request: Request,
) => Promise<{ readonly client: EncounterSyncClient; readonly requestId: RequestId }>;

type EncounterParams = Readonly<{ encounterId: string }>;

/**
 * The API decides who may sync and what it costs; this Worker publishes the jobs it created.
 * Without a queue nothing is requested, so no quota is spent on jobs nobody would run soon.
 * Once the API created the jobs the sync is accepted, even if a send fails, so the person
 * follows it while the recovery cron runs what the queue missed.
 */
export async function handleRequestEncounterProviderSync(
  request: Request,
  params: EncounterParams,
  deps: {
    readonly connect: ConnectEncounterSyncApi;
    readonly getQueue: () => Promise<ProviderSyncJobQueue | undefined>;
    readonly report: (cause: unknown) => void;
  },
): Promise<Response> {
  return respond(async () => {
    const { client, requestId } = await deps.connect(request);
    const queue = await deps.getQueue();
    if (!queue) {
      return apiErrorResponse(
        503,
        {
          code: "game_data.sync_queue_unavailable",
          messageKey: "errors.game_data.sync_queue_unavailable",
        },
        requestId,
      );
    }
    const requested = await client.encounters.requestProviderSync(params.encounterId);
    for (const cause of await publishProviderSyncJobs(queue, requested.jobs)) deps.report(cause);
    return jsonResponse(requestEncounterProviderSyncResponseSchema.parse(requested), 202);
  });
}

export function handleGetEncounterProviderSync(
  request: Request,
  params: EncounterParams,
  connect: ConnectEncounterSyncApi,
): Promise<Response> {
  return respond(async () => {
    const { client } = await connect(request);
    return jsonResponse(
      encounterProviderSyncSchema.parse(
        await client.encounters.getProviderSync(params.encounterId),
      ),
    );
  });
}

async function respond(handle: () => Promise<Response>): Promise<Response> {
  try {
    return await handle();
  } catch (error) {
    if (!(error instanceof Error)) return productApiBffErrorResponse({ kind: "unexpected" });
    return productApiBffErrorResponseForError(error);
  }
}
