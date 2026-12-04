import { compareByTime, compareTime } from "@futrob/shared-kernel";
import type { ProviderSyncJob } from "../entities/provider-sync-job.ts";
import { providerSyncStillCovered } from "./provider-sync-enqueue-coverage.ts";

/**
 * A person may sync the same club and mode again once this elapses after its last sync
 * finished. Shorter than the cron's cooldown: someone who just played waits for EA, not for us.
 */
export const PROVIDER_SYNC_MANUAL_COOLDOWN_MS = 5 * 60 * 1000;

/** What a person sees of the syncs behind one request, from the latest job of each target. */
export type ProviderSyncSummary =
  | { readonly state: "idle" }
  | {
      readonly state: "syncing";
      readonly lastCompletedAt: Date | null;
      /** Earliest automatic retry after a provider failure; null while nothing failed. */
      readonly nextRetryAt: Date | null;
      readonly lastErrorCode: string | null;
    }
  | {
      readonly state: "succeeded";
      readonly lastCompletedAt: Date;
      /** Null when a new sync may start now. */
      readonly cooldownUntil: Date | null;
    }
  | {
      readonly state: "failed";
      readonly lastCompletedAt: Date;
      readonly lastErrorCode: string;
      readonly cooldownUntil: Date | null;
    };

/**
 * A target whose latest job is dead stays failed until a later sync of it succeeds, so a
 * partial failure is never hidden behind the other targets' successes.
 */
export function summarizeProviderSync(
  latest: readonly (ProviderSyncJob | null)[],
  now: Date,
  cooldownMs: number,
): ProviderSyncSummary {
  const jobs = latest.filter((job): job is ProviderSyncJob => job !== null);
  const completed = jobs.flatMap((job) =>
    job.status === "succeeded" || job.status === "dead" ? [job] : [],
  );
  const lastCompletedAt =
    completed
      .map((job) => job.completedAt)
      .sort(compareTime)
      .at(-1) ?? null;

  const retries = jobs.flatMap((job) => (job.status === "retry_scheduled" ? [job] : []));
  if (jobs.some((job) => job.status !== "succeeded" && job.status !== "dead")) {
    const nextRetry = retries.sort(compareByTime((job) => job.availableAt))[0];
    return {
      state: "syncing",
      lastCompletedAt,
      nextRetryAt: nextRetry?.availableAt ?? null,
      lastErrorCode: nextRetry?.lastErrorCode ?? null,
    };
  }
  if (lastCompletedAt === null) return { state: "idle" };

  const cooldownUntil = latest.every((job) => providerSyncStillCovered(job, now, cooldownMs))
    ? new Date(Math.min(...completed.map((job) => job.completedAt.getTime())) + cooldownMs)
    : null;
  const failure = completed
    .flatMap((job) => (job.status === "dead" ? [job] : []))
    .sort(compareByTime((job) => job.completedAt))
    .at(-1);
  return failure
    ? { state: "failed", lastCompletedAt, lastErrorCode: failure.lastErrorCode, cooldownUntil }
    : { state: "succeeded", lastCompletedAt, cooldownUntil };
}
