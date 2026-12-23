import {
  enqueueDueProviderSyncsResponseSchema,
  providerSyncJobResponseSchema,
  type ProviderSyncJobResponse,
} from "@futrob/api-contracts";
import { postInternalJob, type InternalJobDeps } from "./internal-job.ts";

const MAX_QUEUE_DELAY_SECONDS = 43_200;

export interface GameDataSyncQueueMessage {
  readonly jobId: string;
  readonly requestId: string;
}

/** The job's durable state after this delivery; `conflict` is a 409 (already settled elsewhere). */
export type GameDataSyncJobOutcome = ProviderSyncJobResponse["status"] | "conflict";

export type GameDataSyncJobResult =
  | { readonly action: "ack"; readonly status: GameDataSyncJobOutcome }
  | {
      readonly action: "retry";
      readonly status: GameDataSyncJobOutcome;
      readonly delaySeconds: number;
    };

export async function handleGameDataSyncJob(
  message: GameDataSyncQueueMessage,
  deps: InternalJobDeps & { readonly now?: () => Date },
): Promise<GameDataSyncJobResult> {
  const response = await postInternalJob(
    deps,
    `/internal/game-data/sync-jobs/${encodeURIComponent(message.jobId)}/run`,
    { "X-Request-ID": message.requestId },
  );
  if (response.status === 409) {
    return { action: "ack", status: "conflict" };
  }
  if (!response.ok) {
    throw new Error(`Provider sync runner returned ${response.status}`);
  }
  const raw: unknown = await response.json().catch(() => null);
  const job = providerSyncJobResponseSchema.parse(raw);
  if (job.status === "retry_scheduled" || job.status === "queued") {
    return {
      action: "retry",
      status: job.status,
      delaySeconds: retryDelaySeconds(job.availableAt, deps.now?.() ?? new Date()),
    };
  }
  if (job.status === "running") {
    return {
      action: "retry",
      status: job.status,
      delaySeconds: retryDelaySeconds(job.leaseExpiresAt, deps.now?.() ?? new Date()),
    };
  }
  // `succeeded` or `dead`: the API will not run this job again for this message.
  return { action: "ack", status: job.status };
}

export async function enqueueDueProviderSyncs(
  deps: InternalJobDeps & {
    readonly publish?: (message: GameDataSyncQueueMessage) => Promise<void>;
  },
): Promise<void> {
  const response = await postInternalJob(deps, "/internal/game-data/sync-jobs/enqueue-due");
  if (!response.ok) {
    throw new Error(`Provider sync enqueue returned ${response.status}`);
  }
  const body = enqueueDueProviderSyncsResponseSchema.parse(await response.json());
  const publish = deps.publish;
  if (!publish) return;
  await Promise.all(body.jobs.map((job) => publish({ jobId: job.id, requestId: job.requestId })));
}

export async function recoverNextProviderSyncJob(deps: InternalJobDeps): Promise<void> {
  const response = await postInternalJob(deps, "/internal/game-data/sync-jobs/run-next");
  if (!response.ok) {
    throw new Error(`Provider sync recovery returned ${response.status}`);
  }
}

function retryDelaySeconds(timestamp: string | null, now: Date): number {
  if (!timestamp) return 1;
  return Math.min(
    MAX_QUEUE_DELAY_SECONDS,
    Math.max(1, Math.ceil((new Date(timestamp).getTime() - now.getTime()) / 1_000)),
  );
}
