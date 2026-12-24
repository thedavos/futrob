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
/** Every 15 minutes, off `:00`: a deletion grace period lasts days, so the delay changes nothing. */
export const ACCOUNT_DELETION_CRON = "7,22,37,52 * * * *";

const MS_PER_MINUTE = 60_000;

export type ScheduledJobDeps = InternalJobDeps & {
  readonly publish?: (message: GameDataSyncQueueMessage) => Promise<void>;
};

export interface ScheduledJob {
  /** Sentry `job` tag and log field. */
  readonly name: string;
  run(deps: ScheduledJobDeps): Promise<void>;
}

/** Runs in the minutes where `minute % everyMinutes === offset`; omitted, every time. */
interface JobCadence {
  readonly everyMinutes: number;
  readonly offset: number;
}

interface CronJob extends ScheduledJob {
  readonly cadence?: JobCadence;
}

/**
 * The account allows 5 Cron triggers for production and staging together, so the operational jobs
 * share the every-minute one and spread themselves over the minutes of its `scheduledTime`. The
 * periods divide 60, which keeps every offset on the same minutes of each hour.
 */
const JOBS_BY_CRON = new Map<string, readonly CronJob[]>([
  [
    EVERY_MINUTE_CRON,
    [
      { name: "email_dispatch", run: dispatchDueEmails },
      { name: "upcoming_match_reminders", run: remindUpcomingMatches },
      { name: "recover_next_provider_sync_job", run: recoverNextProviderSyncJob },
      {
        name: "candidate_recalculation",
        run: recoverCandidateRecalculation,
        cadence: { everyMinutes: 2, offset: 1 },
      },
      {
        name: "enqueue_due_provider_syncs",
        run: enqueueDueProviderSyncs,
        cadence: { everyMinutes: 3, offset: 1 },
      },
      {
        name: "schedule_change_expiry",
        run: recoverScheduleChangeExpiry,
        cadence: { everyMinutes: 5, offset: 2 },
      },
      {
        name: "confirmation_expiry",
        run: recoverConfirmationExpiry,
        cadence: { everyMinutes: 5, offset: 3 },
      },
      {
        name: "external_club_crests",
        run: runExternalClubCrestChecks,
        cadence: { everyMinutes: 5, offset: 4 },
      },
    ],
  ],
  [ACCOUNT_DELETION_CRON, [{ name: "account_deletion", run: runDueAccountDeletions }]],
]);

export const SCHEDULED_CRONS: readonly string[] = [...JOBS_BY_CRON.keys()];

/** Jobs due when `cron` fires at `scheduledTime` (epoch ms); `null` for an unclaimed trigger. */
export function scheduledJobsFor(
  cron: string,
  scheduledTime: number,
): readonly ScheduledJob[] | null {
  const jobs = JOBS_BY_CRON.get(cron);
  if (!jobs) return null;
  const minute = Math.floor(scheduledTime / MS_PER_MINUTE);
  return jobs.filter(({ cadence }) => !cadence || minute % cadence.everyMinutes === cadence.offset);
}

/** Unknown Cron expression: a trigger in cloudflare.config.ts that no job list claims. */
export class UnknownCronError extends Error {
  override readonly name = "UnknownCronError";
}

/**
 * Starts the jobs of the trigger that fired, `controller.cron`, that are due in the minute it was
 * scheduled for, `controller.scheduledTime` (a late delivery keeps its minute). Each job settles on its own and
 * its failure is logged and reported with its `job` tag; the returned promises never reject, so
 * they can go straight to `ExecutionContext.waitUntil`.
 */
export function dispatchScheduledJobs(input: {
  readonly cron: string;
  readonly scheduledTime: number;
  readonly deps: ScheduledJobDeps;
  readonly logger: Pick<AppLogger, "error">;
  readonly report: WorkerErrorReporter;
}): readonly Promise<void>[] {
  const jobs = scheduledJobsFor(input.cron, input.scheduledTime);
  if (!jobs) {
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
