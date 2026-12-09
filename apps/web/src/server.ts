import startServer from "@tanstack/react-start/server-entry";
import { createConsoleLogger } from "@futrob/logger";
import { loadCatalog } from "@/shared/presentation/i18n/catalogs.ts";
import { registerWorkers, type QueueBatch } from "@/bootstrap/register-workers.ts";
import { dispatchScheduledJobs } from "@/bootstrap/scheduled-jobs.ts";
import { captureWorkerError, withWorkerSentry } from "@/observability/sentry.ts";
import type { GameDataSyncQueueMessage } from "@/workers/game-data-sync.worker.ts";
import { internalJobTimeoutMs, type InternalJobDeps } from "@/workers/internal-job.ts";

const logger = createConsoleLogger({ format: "plain", scope: "worker" });

interface WorkerEnv {
  readonly FUTROB_API_BASE_URL: string;
  readonly INTERNAL_JOB_SECRET: string;
  /** Per-request cap for internal job POSTs, in milliseconds (see internal-job.ts). */
  readonly INTERNAL_JOB_TIMEOUT_MS?: string;
  readonly NODE_ENV?: string;
  readonly SENTRY_DSN?: string;
  readonly SENTRY_ENVIRONMENT?: string;
  readonly JOB_QUEUE?: {
    send(message: GameDataSyncQueueMessage): Promise<void>;
  };
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

interface ScheduledController {
  readonly scheduledTime: number;
  readonly cron: string;
}

function internalJobDeps(env: WorkerEnv): InternalJobDeps {
  return {
    fetcher: fetch,
    apiBaseUrl: env.FUTROB_API_BASE_URL,
    internalJobSecret: env.INTERNAL_JOB_SECRET,
    timeoutMs: internalJobTimeoutMs(env.INTERNAL_JOB_TIMEOUT_MS),
  };
}

const worker = {
  // SSR renders error/not-found shells even when the root loader never ran (a child
  // `beforeLoad` threw), so every catalog must be resident before the first render.
  async fetch(...args: Parameters<typeof startServer.fetch>) {
    await Promise.all([loadCatalog("es"), loadCatalog("en")]);
    return startServer.fetch(...args);
  },
  async queue(batch: QueueBatch, env: WorkerEnv): Promise<void> {
    logger.info("queue.batch.received", { messageCount: batch.messages.length });
    const startedAt = Date.now();
    try {
      await registerWorkers({
        ...internalJobDeps(env),
        logger,
        report: captureWorkerError,
      }).queue(batch);
    } catch (error) {
      logger.error("queue.batch.failed", {
        messageCount: batch.messages.length,
        durationMs: Date.now() - startedAt,
      });
      captureWorkerError(error, { handler: "queue", job: "game_data_sync" });
      throw error;
    }
    logger.info("queue.batch.completed", { durationMs: Date.now() - startedAt });
  },
  scheduled(controller: ScheduledController, env: WorkerEnv, context: ExecutionContext): void {
    const jobQueue = env.JOB_QUEUE;
    const runs = dispatchScheduledJobs({
      cron: controller.cron,
      deps: {
        ...internalJobDeps(env),
        publish: jobQueue ? (message) => jobQueue.send(message) : undefined,
      },
      logger,
      report: captureWorkerError,
    });
    for (const run of runs) context.waitUntil(run);
  },
};

export default withWorkerSentry(worker);
