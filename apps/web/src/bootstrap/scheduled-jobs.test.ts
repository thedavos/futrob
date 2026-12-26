import { describe, expect, it } from "vite-plus/test";
import config from "../../cloudflare.config.ts";
import { hangingFetcher } from "@/workers/internal-job.test-helper.ts";
import {
  ACCOUNT_DELETION_CRON,
  dispatchScheduledJobs,
  EVERY_MINUTE_CRON,
  SCHEDULED_CRONS,
  scheduledJobsFor,
  UnknownCronError,
} from "./scheduled-jobs.ts";
import type { WorkerErrorExtras, WorkerErrorReporter } from "@/observability/sentry.ts";

const EACH_MINUTE_JOBS = [
  "email_dispatch",
  "upcoming_match_reminders",
  "recover_next_provider_sync_job",
];
/** Minutes of the first half hour in which each staggered job is due. */
const STAGGERED_MINUTES: Readonly<Record<string, readonly number[]>> = {
  candidate_recalculation: [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29],
  enqueue_due_provider_syncs: [1, 4, 7, 10, 13, 16, 19, 22, 25, 28],
  schedule_change_expiry: [2, 7, 12, 17, 22, 27],
  confirmation_expiry: [3, 8, 13, 18, 23, 28],
  external_club_crests: [4, 9, 14, 19, 24, 29],
};
const OPERATIONAL_JOB_COUNT = EACH_MINUTE_JOBS.length + Object.keys(STAGGERED_MINUTES).length;
const HOUR_START = Date.parse("2026-12-24T18:00:00.000Z");
const atMinute = (minute: number) => HOUR_START + minute * 60_000;
const jobNames = (cron: string, scheduledTime: number) =>
  (scheduledJobsFor(cron, scheduledTime) ?? []).map((job) => job.name);

function recorder() {
  const reports: Array<{
    cause: unknown;
    tags: Readonly<Record<string, string>>;
    extras?: WorkerErrorExtras;
  }> = [];
  const logs: Array<{ event: string; fields?: object }> = [];
  const report: WorkerErrorReporter = (cause, tags, extras) => {
    reports.push({ cause, tags, extras });
  };
  const logger = { error: (event: string, fields?: object) => logs.push({ event, fields }) };
  return { reports, logs, report, logger };
}

function pathsCalledBy(cron: string, scheduledTime: number): Promise<string[]> {
  const paths: string[] = [];
  const { report, logger } = recorder();
  return Promise.all(
    dispatchScheduledJobs({
      cron,
      scheduledTime,
      deps: {
        apiBaseUrl: "https://api.futrob.test/v1",
        internalJobSecret: "job-secret",
        fetcher: async (url) => {
          paths.push(new URL(String(url)).pathname.replace("/v1", ""));
          return Response.json({ jobs: [], deleted: 0, postponed: 0, revocationsFailed: 0 });
        },
      },
      logger,
      report,
    }),
  ).then(() => paths.slice().sort());
}

describe("scheduled job dispatch by controller.cron", () => {
  it("runs every operational job on its own cadence and offset over 30 minutes", () => {
    const minutesByJob = new Map<string, number[]>();
    for (let minute = 0; minute < 30; minute += 1) {
      for (const name of jobNames(EVERY_MINUTE_CRON, atMinute(minute))) {
        minutesByJob.set(name, [...(minutesByJob.get(name) ?? []), minute]);
      }
    }
    const everyMinute = Array.from({ length: 30 }, (_, minute) => minute);
    expect(Object.fromEntries(minutesByJob)).toEqual({
      ...Object.fromEntries(EACH_MINUTE_JOBS.map((name) => [name, everyMinute])),
      ...STAGGERED_MINUTES,
    });
  });

  it("never starts every operational job in the same minute, and only the frequent ones at :00", () => {
    const perMinute = Array.from({ length: 60 }, (_, minute) =>
      jobNames(EVERY_MINUTE_CRON, atMinute(minute)),
    );
    expect(perMinute[0]).toEqual(EACH_MINUTE_JOBS);
    expect(Math.max(...perMinute.map((names) => names.length))).toBeLessThan(OPERATIONAL_JOB_COUNT);
  });

  it("keeps the minute of the schedule when the trigger is delivered late", () => {
    expect(jobNames(EVERY_MINUTE_CRON, atMinute(2) + 59_999)).toEqual(
      jobNames(EVERY_MINUTE_CRON, atMinute(2)),
    );
  });

  it("posts only to the runners due in the scheduled minute", async () => {
    await expect(pathsCalledBy(EVERY_MINUTE_CRON, atMinute(4))).resolves.toEqual([
      "/internal/game-data/sync-jobs/enqueue-due",
      "/internal/game-data/sync-jobs/run-next",
      "/internal/notifications/email-dispatch/run",
      "/internal/notifications/upcoming-matches/run",
      "/internal/teams/external-club-crests/run",
    ]);
    await expect(pathsCalledBy(EVERY_MINUTE_CRON, atMinute(23))).resolves.toEqual([
      "/internal/game-data/sync-jobs/run-next",
      "/internal/notifications/email-dispatch/run",
      "/internal/notifications/upcoming-matches/run",
      "/internal/results/candidate-recalculation/run",
      "/internal/results/confirmation-expiry/run",
    ]);
    await expect(pathsCalledBy(EVERY_MINUTE_CRON, atMinute(12))).resolves.toContain(
      "/internal/scheduling/reschedule-expiry/run",
    );
  });

  it.each([7, 22, 37, 52])("runs account deletion alone on its trigger at :%i", async (minute) => {
    expect(jobNames(ACCOUNT_DELETION_CRON, atMinute(minute))).toEqual(["account_deletion"]);
    await expect(pathsCalledBy(ACCOUNT_DELETION_CRON, atMinute(minute))).resolves.toEqual([
      "/internal/identity/account-deletion/run",
    ]);
  });

  it("reports a trigger without jobs instead of running nothing silently", () => {
    const { reports, logs, report, logger } = recorder();
    const runs = dispatchScheduledJobs({
      cron: "*/5 * * * *",
      scheduledTime: atMinute(0),
      deps: {
        apiBaseUrl: "https://api.futrob.test/v1",
        internalJobSecret: "job-secret",
        fetcher: hangingFetcher,
      },
      logger,
      report,
    });
    expect(runs).toEqual([]);
    expect(logs).toEqual([{ event: "scheduled.cron.unknown", fields: { cron: "*/5 * * * *" } }]);
    expect(reports).toEqual([
      {
        cause: expect.any(UnknownCronError),
        tags: { handler: "scheduled", cron: "*/5 * * * *" },
        extras: undefined,
      },
    ]);
  });

  it.each([EVERY_MINUTE_CRON, ACCOUNT_DELETION_CRON])(
    "times out every hung %s job and reports it with its own job tag",
    async (cron) => {
      const { reports, logs, report, logger } = recorder();
      const runs = dispatchScheduledJobs({
        cron,
        scheduledTime: atMinute(7),
        deps: {
          apiBaseUrl: "https://api.futrob.test/v1",
          internalJobSecret: "job-secret",
          fetcher: hangingFetcher,
          timeoutMs: 1,
        },
        logger,
        report,
      });
      // The dispatcher's promises never reject: they go straight to `waitUntil`.
      await Promise.all(runs);
      const names = jobNames(cron, atMinute(7));
      expect(
        reports
          .map((entry) => entry.tags)
          .slice()
          .sort(byJob),
      ).toEqual(
        names
          .map((job) => ({ handler: "scheduled", job, cron }))
          .slice()
          .sort(byJob),
      );
      for (const entry of reports) expect(entry.cause).toMatchObject({ name: "TimeoutError" });
      expect(logs.map((entry) => entry.event)).toEqual(names.map(() => "scheduled.job.failed"));
    },
  );

  it.each(["production", "staging", "development", "preview"])(
    "matches the Cron triggers of cloudflare.config.ts in %s mode",
    (mode) => {
      const { triggers } = config({ mode, isPreview: false }).worker;
      const schedules = triggers.flatMap((trigger) =>
        trigger.type === "scheduled" ? [trigger.schedule] : [],
      );
      expect(schedules.slice().sort()).toEqual(SCHEDULED_CRONS.slice().sort());
      // Workers Free allows 5 per account, shared by the production and staging Workers.
      expect(schedules).toHaveLength(2);
    },
  );
});

const byJob = (a: Readonly<Record<string, string>>, b: Readonly<Record<string, string>>) =>
  (a.job ?? "").localeCompare(b.job ?? "");
