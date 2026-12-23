import type { AppLogger } from "@futrob/logger";
import type { WorkerErrorReporter } from "@/observability/sentry.ts";
import {
  enqueueDueProviderSyncs,
  recoverNextProviderSyncJob,
  type GameDataSyncQueueMessage,
} from "@/workers/game-data-sync.worker.ts";
import { runDueAccountDeletions } from "@/workers/identity-account-deletion.worker.ts";
import type { InternalJobDeps } from "@/workers/internal-job.ts";
import { dispatchDueEmails } from "@/workers/notifications-email-dispatch.worker.ts";
import { remindUpcomingMatches } from "@/workers/notifications-upcoming-match.worker.ts";
import { recoverCandidateRecalculation } from "@/workers/results-candidate-recalculation.worker.ts";
import { recoverConfirmationExpiry } from "@/workers/results-confirmation-expiry.worker.ts";
import { recoverScheduleChangeExpiry } from "@/workers/scheduling-reschedule-expiry.worker.ts";
import { runExternalClubCrestChecks } from "@/workers/teams-external-club-crests.worker.ts";

/**
 * Cron triggers. Each must match a `triggers.scheduled` entry in
 * `apps/web/cloudflare.config.ts`, in every mode; `scheduled-jobs.test.ts` checks both lists
 * stay in sync.
 */
export const EVERY_MINUTE_CRON = "* * * * *";
/** Hourly: an account deletion grace period lasts days, so minutes of delay change nothing. */
export const ACCOUNT_DELETION_CRON = "7 * * * *";

export type ScheduledJobDeps = InternalJobDeps & {
  readonly publish?: (message: GameDataSyncQueueMessage) => Promise<void>;
};

export interface ScheduledJob {
  /** Sentry `job` tag and log field. */
  readonly name: string;
  run(deps: ScheduledJobDeps): Promise<void>;
}

const JOBS_BY_CRON = new Map<string, readonly ScheduledJob[]>([
  [
    EVERY_MINUTE_CRON,
    [
      { name: "schedule_change_expiry", run: recoverScheduleChangeExpiry },
      { name: "confirmation_expiry", run: recoverConfirmationExpiry },
      { name: "candidate_recalculation", run: recoverCandidateRecalculation },
      { name: "upcoming_match_reminders", run: remindUpcomingMatches },
      { name: "email_dispatch", run: dispatchDueEmails },
      { name: "external_club_crests", run: runExternalClubCrestChecks },
      { name: "enqueue_due_provider_syncs", run: enqueueDueProviderSyncs },
      { name: "recover_next_provider_sync_job", run: recoverNextProviderSyncJob },
    ],
  ],
  [ACCOUNT_DELETION_CRON, [{ name: "account_deletion", run: runDueAccountDeletions }]],
]);

export const SCHEDULED_CRONS: readonly string[] = [...JOBS_BY_CRON.keys()];

export function scheduledJobsFor(cron: string): readonly ScheduledJob[] {
  return JOBS_BY_CRON.get(cron) ?? [];
}

/** Unknown Cron expression: a trigger in cloudflare.config.ts that no job list claims. */
export class UnknownCronError extends Error {
  override readonly name = "UnknownCronError";
}

/**
 * Starts the jobs of the trigger that fired, `controller.cron`. Each job settles on its own and
 * its failure is logged and reported with its `job` tag; the returned promises never reject, so
 * they can go straight to `ExecutionContext.waitUntil`.
 */
export function dispatchScheduledJobs(input: {
  readonly cron: string;
  readonly deps: ScheduledJobDeps;
  readonly logger: Pick<AppLogger, "error">;
  readonly report: WorkerErrorReporter;
}): readonly Promise<void>[] {
  const jobs = scheduledJobsFor(input.cron);
  if (jobs.length === 0) {
    input.logger.error("scheduled.cron.unknown", { cron: input.cron });
    input.report(new UnknownCronError(`No scheduled jobs for cron "${input.cron}"`), {
      handler: "scheduled",
      cron: input.cron,
    });
    return [];
  }
  return jobs.map((job) =>
    job.run(input.deps).catch((cause: unknown) => {
      input.logger.error("scheduled.job.failed", {
        job: job.name,
        cron: input.cron,
        error: cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause),
      });
      input.report(cause, { handler: "scheduled", job: job.name, cron: input.cron });
    }),
  );
}
