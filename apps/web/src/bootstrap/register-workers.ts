import type { AppLogger } from "@futrob/logger";
import { z } from "zod";
import { handleGameDataSyncJob } from "@/workers/game-data-sync.worker.ts";
import type { InternalJobDeps } from "@/workers/internal-job.ts";
import type { WorkerErrorReporter } from "@/observability/sentry.ts";

export interface QueueMessage<T> {
  readonly body: T;
  ack(): void;
  retry(options?: { readonly delaySeconds?: number }): void;
}

export interface QueueBatch {
  readonly messages: readonly QueueMessage<unknown>[];
}

const gameDataSyncQueueMessageSchema = z.object({
  jobId: z.string().min(1),
  requestId: z.string().min(1),
});

const QUEUE_JOB = "game_data_sync";

/** A queue body failed validation. Carries the schema issues, never the body itself. */
export class InvalidQueueMessageError extends Error {
  override readonly name = "InvalidQueueMessageError";
}

export function registerWorkers(
  deps: InternalJobDeps & {
    readonly now?: () => Date;
    readonly logger: Pick<AppLogger, "info" | "warn" | "error">;
    readonly report: WorkerErrorReporter;
  },
) {
  return {
    /**
     * Every message settles on its own: a failure is logged and reported here, before `retry()`,
     * because the batch promise still resolves and no outer boundary would see it. After
     * `max_retries`, Cloudflare moves the message to the DLQ (see docs/operations/job-queue-dlq.md).
     */
    async queue(batch: QueueBatch): Promise<void> {
      await Promise.all(
        batch.messages.map(async (message) => {
          const parsed = gameDataSyncQueueMessageSchema.safeParse(message.body);
          if (!parsed.success) {
            // Only where and why validation failed: the body may hold anything.
            const issues = parsed.error.issues.map(
              (issue) => `${issue.path.join(".") || "(root)"}:${issue.code}`,
            );
            deps.logger.warn("queue.message.invalid", { job: QUEUE_JOB, issues: issues.join(",") });
            deps.report(
              new InvalidQueueMessageError("Queue message failed validation"),
              { handler: "queue", job: QUEUE_JOB },
              { issues },
            );
            message.ack();
            return;
          }
          const { jobId, requestId } = parsed.data;
          try {
            const result = await handleGameDataSyncJob(parsed.data, deps);
            // The durable status is what proves a redrive worked: `dead` is acknowledged too.
            deps.logger.info("queue.message.settled", {
              job: QUEUE_JOB,
              jobId,
              requestId,
              action: result.action,
              status: result.status,
            });
            if (result.action === "ack") {
              message.ack();
            } else {
              // The API decides when the job may run again; keep its delay.
              message.retry({ delaySeconds: result.delaySeconds });
            }
          } catch (error) {
            deps.logger.error("queue.message.failed", {
              job: QUEUE_JOB,
              jobId,
              requestId,
              error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
            });
            deps.report(error, {
              handler: "queue",
              job: QUEUE_JOB,
              job_id: jobId,
              request_id: requestId,
            });
            message.retry();
          }
        }),
      );
    },
  };
}
