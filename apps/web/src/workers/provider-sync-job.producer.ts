import type { GameDataSyncQueueMessage } from "./game-data-sync.worker.ts";

export interface ProviderSyncJobQueue {
  send(message: GameDataSyncQueueMessage): Promise<void>;
}

/**
 * Publishes only each persisted job's identity; the consumer reads the job from the API.
 * One failed send does not stop the others, and the recovery cron runs the jobs it missed.
 * Returns why each failed send failed.
 */
export async function publishProviderSyncJobs(
  queue: ProviderSyncJobQueue,
  jobs: readonly { readonly id: string; readonly requestId: string }[],
): Promise<readonly unknown[]> {
  const sends = await Promise.allSettled(
    jobs.map((job) => queue.send({ jobId: job.id, requestId: job.requestId })),
  );
  return sends.flatMap((send) => (send.status === "rejected" ? [send.reason] : []));
}
