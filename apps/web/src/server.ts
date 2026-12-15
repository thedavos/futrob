import { recoverScheduleChangeExpiry } from "@/workers/scheduling-reschedule-expiry.worker.ts";
import startServer from "@tanstack/react-start/server-entry";
import { loadCatalog } from "@/shared/presentation/i18n/catalogs.ts";
import { registerWorkers, type QueueBatch } from "@/bootstrap/register-workers.ts";
import { captureWorkerError, withWorkerSentry } from "@/observability/sentry.ts";
import { serveEdgeCachedPage } from "@/shared/infrastructure/http/edge-page-cache.ts";
import { workersDefaultCache } from "@/shared/infrastructure/http/public-read-cache.ts";
import { createConsoleLogger } from "@futrob/logger";
import { recoverCandidateRecalculation } from "@/workers/results-candidate-recalculation.worker.ts";
import { recoverConfirmationExpiry } from "@/workers/results-confirmation-expiry.worker.ts";
import { remindUpcomingMatches } from "@/workers/notifications-upcoming-match.worker.ts";
import { dispatchDueEmails } from "@/workers/notifications-email-dispatch.worker.ts";
import { runDueAccountDeletions } from "@/workers/identity-account-deletion.worker.ts";
import { runExternalClubCrestChecks } from "@/workers/teams-external-club-crests.worker.ts";
import {
  enqueueDueProviderSyncs,
  recoverNextProviderSyncJob,
  type GameDataSyncQueueMessage,
} from "@/workers/game-data-sync.worker.ts";

const logger = createConsoleLogger({ format: "plain", scope: "worker" });

interface WorkerEnv {
  readonly FUTROB_API_BASE_URL: string;
  readonly INTERNAL_JOB_SECRET: string;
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

const worker = {
  // Cloudflare calls (request, env, context); TanStack Start reads its bindings itself.
  async fetch(request: Request, env?: WorkerEnv, context?: ExecutionContext) {
    const render = async () => {
      // SSR renders error/not-found shells even when the root loader never ran (a child
      // `beforeLoad` threw), so every catalog must be resident before the first render.
      await Promise.all([loadCatalog("es"), loadCatalog("en")]);
      return startServer.fetch(request);
    };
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
        fetcher: fetch,
        apiBaseUrl: env.FUTROB_API_BASE_URL,
        internalJobSecret: env.INTERNAL_JOB_SECRET,
      }).queue(batch);
    } catch (error) {
      logger.error("queue.batch.failed", {
        messageCount: batch.messages.length,
        durationMs: Date.now() - startedAt,
      });
      captureWorkerError(error, { handler: "queue" });
      throw error;
    }
    logger.info("queue.batch.completed", { durationMs: Date.now() - startedAt });
  },
  scheduled(controller: ScheduledController, env: WorkerEnv, context: ExecutionContext): void {
    const deps = {
      fetcher: fetch,
      apiBaseUrl: env.FUTROB_API_BASE_URL,
      internalJobSecret: env.INTERNAL_JOB_SECRET,
    };
    context.waitUntil(
      recoverScheduleChangeExpiry(deps).catch((cause) => {
        captureWorkerError(cause, {
          handler: "scheduled",
          job: "schedule_change_expiry",
          cron: controller.cron,
        });
      }),
    );
    context.waitUntil(
      recoverConfirmationExpiry(deps).catch((cause) => {
        captureWorkerError(cause, {
          handler: "scheduled",
          job: "confirmation_expiry",
          cron: controller.cron,
        });
      }),
    );
    context.waitUntil(
      runDueAccountDeletions(deps).catch((cause) => {
        captureWorkerError(cause, {
          handler: "scheduled",
          job: "account_deletion",
          cron: controller.cron,
        });
      }),
    );
    context.waitUntil(
      recoverCandidateRecalculation(deps).catch((cause) => {
        captureWorkerError(cause, {
          handler: "scheduled",
          job: "candidate_recalculation",
          cron: controller.cron,
        });
      }),
    );
    context.waitUntil(
      remindUpcomingMatches(deps).catch((cause) => {
        captureWorkerError(cause, {
          handler: "scheduled",
          job: "upcoming_match_reminders",
          cron: controller.cron,
        });
      }),
    );
    context.waitUntil(
      dispatchDueEmails(deps).catch((cause) => {
        captureWorkerError(cause, {
          handler: "scheduled",
          job: "email_dispatch",
          cron: controller.cron,
        });
      }),
    );
    context.waitUntil(
      runExternalClubCrestChecks(deps).catch((cause) => {
        captureWorkerError(cause, {
          handler: "scheduled",
          job: "external_club_crests",
          cron: controller.cron,
        });
      }),
    );
    const jobQueue = env.JOB_QUEUE;
    context.waitUntil(
      enqueueDueProviderSyncs({
        fetcher: fetch,
        apiBaseUrl: env.FUTROB_API_BASE_URL,
        internalJobSecret: env.INTERNAL_JOB_SECRET,
        publish: jobQueue ? (message) => jobQueue.send(message) : undefined,
      }).catch((cause) => {
        captureWorkerError(cause, {
          handler: "scheduled",
          job: "enqueue_due_provider_syncs",
          cron: controller.cron,
        });
      }),
    );
    context.waitUntil(
      recoverNextProviderSyncJob({
        fetcher: fetch,
        apiBaseUrl: env.FUTROB_API_BASE_URL,
        internalJobSecret: env.INTERNAL_JOB_SECRET,
      }).catch((cause) => {
        captureWorkerError(cause, { handler: "scheduled", cron: controller.cron });
      }),
    );
  },
};

export default withWorkerSentry(worker);
