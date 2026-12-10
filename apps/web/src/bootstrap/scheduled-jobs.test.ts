import { readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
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

const OPERATIONAL_JOBS = [
  "schedule_change_expiry",
  "confirmation_expiry",
  "candidate_recalculation",
  "upcoming_match_reminders",
  "email_dispatch",
  "enqueue_due_provider_syncs",
  "recover_next_provider_sync_job",
];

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

function pathsCalledBy(cron: string): Promise<string[]> {
  const paths: string[] = [];
  const { report, logger } = recorder();
  return Promise.all(
    dispatchScheduledJobs({
      cron,
      deps: {
        apiBaseUrl: "https://api.futrob.test/api/v1",
        internalJobSecret: "job-secret",
        fetcher: async (url) => {
          paths.push(new URL(String(url)).pathname.replace("/api/v1", ""));
          return Response.json({ jobs: [], deleted: 0, postponed: 0, revocationsFailed: 0 });
        },
      },
      logger,
      report,
    }),
  ).then(() => paths.slice().sort());
}

describe("scheduled job dispatch by controller.cron", () => {
  it("runs only the operational runners on the every-minute trigger", async () => {
    expect(scheduledJobsFor(EVERY_MINUTE_CRON).map((job) => job.name)).toEqual(OPERATIONAL_JOBS);
    await expect(pathsCalledBy(EVERY_MINUTE_CRON)).resolves.toEqual([
      "/internal/game-data/sync-jobs/enqueue-due",
      "/internal/game-data/sync-jobs/run-next",
      "/internal/notifications/email-dispatch/run",
      "/internal/notifications/upcoming-matches/run",
      "/internal/results/candidate-recalculation/run",
      "/internal/results/confirmation-expiry/run",
      "/internal/scheduling/reschedule-expiry/run",
    ]);
  });

  it("runs account deletion only on its less frequent trigger", async () => {
    expect(scheduledJobsFor(ACCOUNT_DELETION_CRON).map((job) => job.name)).toEqual([
      "account_deletion",
    ]);
    await expect(pathsCalledBy(ACCOUNT_DELETION_CRON)).resolves.toEqual([
      "/internal/identity/account-deletion/run",
    ]);
  });

  it("reports a trigger without jobs instead of running nothing silently", () => {
    const { reports, logs, report, logger } = recorder();
    const runs = dispatchScheduledJobs({
      cron: "*/5 * * * *",
      deps: {
        apiBaseUrl: "https://api.futrob.test/api/v1",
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
        deps: {
          apiBaseUrl: "https://api.futrob.test/api/v1",
          internalJobSecret: "job-secret",
          fetcher: hangingFetcher,
          timeoutMs: 1,
        },
        logger,
        report,
      });
      // The dispatcher's promises never reject: they go straight to `waitUntil`.
      await Promise.all(runs);
      const names = scheduledJobsFor(cron).map((job) => job.name);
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

  it("matches the Cron triggers of every wrangler.jsonc environment", () => {
    const config = readFileSync(new URL("../../wrangler.jsonc", import.meta.url), "utf8");
    const cronLists = [...config.matchAll(/"crons":\s*\[([^\]]*)\]/g)].map((match) =>
      [...(match[1] ?? "").matchAll(/"([^"]+)"/g)]
        .map((cron) => cron[1])
        .slice()
        .sort(),
    );
    expect(cronLists.length).toBeGreaterThanOrEqual(2);
    for (const crons of cronLists) expect(crons).toEqual(SCHEDULED_CRONS.slice().sort());
  });
});

const byJob = (a: Readonly<Record<string, string>>, b: Readonly<Record<string, string>>) =>
  (a.job ?? "").localeCompare(b.job ?? "");
