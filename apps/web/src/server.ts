import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { createConsoleLogger } from "@futrob/logger";
import { loadCatalog } from "@/shared/presentation/i18n/catalogs.ts";
import { registerWorkers, type QueueBatch } from "@/bootstrap/register-workers.ts";
import { createRequestRenderer, withI18nCatalogs } from "@/bootstrap/render-request.ts";
import { dispatchScheduledJobs } from "@/bootstrap/scheduled-jobs.ts";
import { captureWorkerError, withWorkerSentry } from "@/observability/sentry.ts";
import { serveEdgeCachedPage } from "@/shared/infrastructure/http/edge-page-cache.ts";
import { workersDefaultCache } from "@/shared/infrastructure/http/public-read-cache.ts";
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
  /** Cloudflare version metadata: the deployment id keys the edge page cache. */
  readonly CF_VERSION_METADATA?: { readonly id: string };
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

async function loadCatalogs(): Promise<void> {
  await Promise.all([loadCatalog("es"), loadCatalog("en")]);
}

const startFetch = createStartHandler(withI18nCatalogs(loadCatalogs, defaultStreamHandler));
const renderRequest = createRequestRenderer({
  loadCatalogs,
  serve: (request) => startFetch(request),
});

const worker = {
  // Cloudflare calls (request, env, context); TanStack Start reads its bindings itself.
  async fetch(request: Request, env?: WorkerEnv, context?: ExecutionContext) {
    const render = () => renderRequest(request);
    // Anonymous portal pages answer from the data center's copy before any loader runs (#407).
    // Development renders every request, so edits show up at once.
    if (env?.NODE_ENV !== "production" || !context) return render();
    return serveEdgeCachedPage({
      request,
      deployment: env.CF_VERSION_METADATA?.id ?? "unversioned",
      cache: workersDefaultCache(),
      waitUntil: (task) => context.waitUntil(task),
      render,
    });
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
      scheduledTime: controller.scheduledTime,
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
