import type { ProviderSyncJob } from "../entities/provider-sync-job.ts";

/** EA Clubs modes that can fill an official slot. The competition does not store the mode. */
export const PROVIDER_SYNC_MATCH_TYPES = ["leagueMatch", "playoffMatch", "friendlyMatch"] as const;

/** Same page size as the recent-matches read, so a sync sees the list an organizer would. */
export const PROVIDER_SYNC_MAX_RESULT_COUNT = 50;

/** A finished sync is not repeated until this elapses. The minute cron would otherwise reopen it. */
export const PROVIDER_SYNC_ENQUEUE_COOLDOWN_MS = 15 * 60 * 1000;

/** New jobs persisted on one cron tick. The next tick continues the remainder. */
export const PROVIDER_SYNC_DUE_ENQUEUE_LIMIT = 20;

/** Uncovered targets returned per tick, after excluding active jobs and the cooldown. */
export const PROVIDER_SYNC_DUE_SCAN_LIMIT = 240;

export function providerSyncStillCovered(
  job: ProviderSyncJob | null,
  now: Date,
  cooldownMs: number,
): boolean {
  if (job === null) return false;
  switch (job.status) {
    case "queued":
    case "running":
    case "retry_scheduled":
      return true;
    case "succeeded":
    case "dead":
      return now.getTime() - job.completedAt.getTime() < cooldownMs;
    default: {
      const _exhaustive: never = job;
      return _exhaustive;
    }
  }
}
