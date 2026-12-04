import type { GameDataSyncQueueMessage } from "./game-data-sync.worker.ts";

export interface ProviderSyncJobQueue {
  send(message: GameDataSyncQueueMessage): Promise<void>;
}

/** Publishes only each persisted job's identity; the consumer reads the job from the API. */
export async function publishProviderSyncJobs(
  queue: ProviderSyncJobQueue,
  jobs: readonly { readonly id: string; readonly requestId: string }[],
): Promise<void> {
  for (const job of jobs) await queue.send({ jobId: job.id, requestId: job.requestId });
}
